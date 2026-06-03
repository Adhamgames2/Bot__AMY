import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  isJidGroup,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import qrcode from 'qrcode-terminal';
import QRCode from 'qrcode';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { containsLink, checkSpam } from './filters.js';
import { containsProfanity } from './profanity.js';
import { store } from './store.js';
import { handleCommand } from './commands.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SESSION_DIR = path.resolve(__dirname, '../../../whatsapp-session');

// تحويل رقم التليفون للصيغة الدولية (مثال: 01228764414 → 201228764414)
function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  // لو بدأ بـ 0 → صيغة محلية مصرية، استبدل 0 بـ 20
  if (digits.startsWith('0')) return '20' + digits.slice(1);
  return digits;
}

const OWNER_PHONE   = normalizePhone(process.env['OWNER_PHONE'] ?? '');
const USE_PAIRING   = process.env['USE_PAIRING_CODE'] === 'true';
const BOT_PASSWORD  = process.env['BOT_PASSWORD']    ?? '';

// أرقام إضافية تملك صلاحيات المالك (مفصولة بفاصلة)
const TRUSTED_PHONES = new Set<string>(
  (process.env['TRUSTED_PHONES'] ?? '')
    .split(',')
    .map(p => normalizePhone(p.trim()))
    .filter(Boolean),
);

// جلسة مؤقتة: أرقام حصلت على صلاحيات عبر الباسورد
const sessionTrusted = new Set<string>();

if (!OWNER_PHONE) {
  console.error('❌ يجب تعيين OWNER_PHONE');
  process.exit(1);
}

const ownerJid = `${OWNER_PHONE}@s.whatsapp.net`;

console.log('🤖 بدء تشغيل بوت واتساب...');
console.log(`👑 المالك: ${OWNER_PHONE}`);
if (TRUSTED_PHONES.size) console.log(`🔐 أرقام موثوقة: ${[...TRUSTED_PHONES].join(', ')}`);
console.log(USE_PAIRING ? '🔑 وضع: Pairing Code' : '📱 وضع: QR Code');

// ─── helpers ────────────────────────────────────────────────────────────────

function isOwnerOrTrusted(phone: string): boolean {
  return phone === OWNER_PHONE || TRUSTED_PHONES.has(phone) || sessionTrusted.has(phone);
}

async function notifyOwner(
  sock: ReturnType<typeof makeWASocket>,
  message: string,
): Promise<void> {
  try { await sock.sendMessage(ownerJid, { text: message }); } catch {}
}

async function isGroupAdmin(
  sock: ReturnType<typeof makeWASocket>,
  groupJid: string,
  participantJid: string,
): Promise<boolean> {
  try {
    const meta   = await sock.groupMetadata(groupJid);
    const member = meta.participants.find(p => p.id === participantJid);
    return member?.admin === 'admin' || member?.admin === 'superadmin';
  } catch { return false; }
}

// ─── start ──────────────────────────────────────────────────────────────────

async function startBot(): Promise<void> {
  const { version }          = await fetchLatestBaileysVersion();
  const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);

  const sock = makeWASocket({
    version,
    auth: state,
    browser: ['WhatsApp Bot', 'Chrome', '120.0.0'],
    getMessage: async () => undefined,
  });

  sock.ev.on('creds.update', saveCreds);

  // ─── Pairing Code ──────────────────────────────────────────────────────
  if (USE_PAIRING && !sock.authState.creds.registered) {
    setTimeout(async () => {
      try {
        const phone = OWNER_PHONE.startsWith('0')
          ? `20${OWNER_PHONE.slice(1)}`
          : OWNER_PHONE;
        const code      = await sock.requestPairingCode(phone);
        const formatted = code.match(/.{1,4}/g)?.join('-') ?? code;
        console.log('\n╔══════════════════════════════════╗');
        console.log('║   🔑 كود الربط (Pairing Code)    ║');
        console.log('╠══════════════════════════════════╣');
        console.log(`║      ${formatted.padEnd(26)}║`);
        console.log('╚══════════════════════════════════╝');
        console.log('\n1. واتساب > الأجهزة المرتبطة > ربط جهاز');
        console.log('2. اضغط "ربط بالهاتف"');
        console.log(`3. أدخل: ${formatted}\n`);
      } catch (err) {
        console.error('❌ فشل Pairing Code:', err);
      }
    }, 3000);
  }

  // ─── Connection ────────────────────────────────────────────────────────
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && !USE_PAIRING) {
      console.log('\n📱 امسح الـ QR من واتساب > الأجهزة المرتبطة > ربط جهاز:\n');
      qrcode.generate(qr, { small: true });
      console.log('\n');
      const qrPath = path.resolve(__dirname, '../../../qr.png');
      await QRCode.toFile(qrPath, qr, { width: 512, margin: 2 });
      console.log(`🖼️ تم حفظ QR كصورة: ${qrPath}`);
    }
    if (connection === 'open') {
      console.log('✅ متصل بواتساب!');
      await notifyOwner(sock, '✅ *البوت متصل الآن*\n\nاكتب .اوامر في أي جروب لعرض الأوامر.\nأو ابعت .دخول [الباسورد] هنا في الخاص للحصول على صلاحيات المالك.');
    }
    if (connection === 'close') {
      const code = (lastDisconnect?.error as Boom)?.output?.statusCode;
      if (code !== DisconnectReason.loggedOut) {
        console.log(`🔌 انقطع (${code})، إعادة اتصال...`);
        setTimeout(() => void startBot(), 5000);
      } else {
        console.log('⚠️ تم تسجيل الخروج. احذف whatsapp-session وأعد التشغيل.');
      }
    }
  });

  // ─── Private messages (.دخول للباسورد) ────────────────────────────────
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const msg of messages) {
      if (!msg.message || msg.key.fromMe) continue;

      const jid    = msg.key.remoteJid!;
      const isPriv = !isJidGroup(jid);
      const text   =
        msg.message.conversation ??
        msg.message.extendedTextMessage?.text ?? '';

      // ─── .دخول [باسورد] في الخاص ─────────────────────────────────────
      if (isPriv && text.startsWith('.دخول ')) {
        const entered = text.slice(6).trim();
        const phone   = jid.split('@')[0]!;
        if (BOT_PASSWORD && entered === BOT_PASSWORD) {
          sessionTrusted.add(phone);
          await sock.sendMessage(jid, {
            text: '✅ *تم التحقق من الباسورد*\n\nلديك الآن صلاحيات المالك في هذه الجلسة.\nيمكنك استخدام كل الأوامر في أي جروب.',
          });
          await notifyOwner(sock, `🔐 *تسجيل دخول جديد*\n\nالرقم +${phone} حصل على صلاحيات عبر الباسورد.`);
        } else {
          await sock.sendMessage(jid, { text: '❌ كلمة المرور غلط.' });
        }
        continue;
      }

      // ─── تجاهل رسائل الخاص الأخرى ───────────────────────────────────
      if (isPriv) continue;

      // ─── معالجة رسائل الجروبات ───────────────────────────────────────
      const groupJid   = jid;
      const senderJid  = msg.key.participant ?? jid;
      const senderPhone = senderJid.split('@')[0]!;
      const ownerOrTrusted = isOwnerOrTrusted(senderPhone);
      const isAdmin    = await isGroupAdmin(sock, groupJid, senderJid);
      const settings   = store.getGroup(groupJid);

      const msgText =
        msg.message.conversation ??
        msg.message.extendedTextMessage?.text ??
        msg.message.imageMessage?.caption ??
        msg.message.videoMessage?.caption ?? '';

      // ─── أوامر: أي حد يقدر يبعت أمر (المشرفين والمالك هم اللي يقدروا يستخدموا كلها) ─
      if (msgText.startsWith('.')) {
        await handleCommand(sock, groupJid, senderJid, msgText, OWNER_PHONE, isOwnerOrTrusted, isAdmin);
        continue;
      }

      // ─── المالك والموثوقون والمشرفون معفيون من الفلاتر ───────────────
      if (ownerOrTrusted || isAdmin) continue;

      // ─── الحماية ──────────────────────────────────────────────────────
      if (!settings.protectionEnabled) continue;

      let violation: string | null = null;
      if (msg.message.stickerMessage)     violation = 'ملصق';
      else if (containsLink(msgText))     violation = 'رابط';
      else if (containsProfanity(msgText)) violation = 'شتيمة أو لفظ نابي';
      else if (checkSpam(senderJid, groupJid)) violation = 'سبام';

      if (!violation) continue;

      try { await sock.sendMessage(groupJid, { delete: msg.key }); } catch {}

      const warningKey = `${senderJid}:${groupJid}`;
      const warnings   = store.addWarning(warningKey);

      if (warnings >= 3) {
        try {
          await sock.groupParticipantsUpdate(groupJid, [senderJid], 'remove');
          await sock.sendMessage(groupJid, {
            text: `⛔ تم طرد @${senderPhone} بعد 3 مخالفات (${violation})`,
            mentions: [senderJid],
          });
          store.clearWarnings(warningKey);
          await notifyOwner(sock,
            `🚨 *طرد تلقائي*\n👤 +${senderPhone}\n📋 ${violation}\n🏠 ${groupJid}`);
        } catch {
          await sock.sendMessage(groupJid, {
            text: `⚠️ لا أملك صلاحية طرد @${senderPhone}. اجعلني مشرفاً.`,
            mentions: [senderJid],
          });
        }
      } else {
        await sock.sendMessage(groupJid, {
          text: `⚠️ *تحذير ${warnings}/3* لـ @${senderPhone}\nالسبب: ${violation}`,
          mentions: [senderJid],
        });
      }
    }
  });

  // ─── أحداث الجروب ─────────────────────────────────────────────────────
  sock.ev.on('group-participants.update', async ({ id: groupJid, participants, action, author }) => {
    const settings = store.getGroup(groupJid);

    if (action === 'add' && settings.welcomeEnabled) {
      for (const pJid of participants) {
        const phone = pJid.split('@')[0]!;
        await sock.sendMessage(groupJid, {
          text: `${settings.welcomeMessage}\n\n👤 @${phone}`,
          mentions: [pJid],
        });
      }
    }

    if (action === 'remove' && author && settings.protectionEnabled) {
      const authorPhone    = author.split('@')[0]!;
      const authorTrusted  = isOwnerOrTrusted(authorPhone);
      const removedList    = participants.map(p => `+${p.split('@')[0]}`).join(', ');

      await notifyOwner(sock,
        `${authorTrusted ? '📋 تقرير طرد' : '⚠️ تنبيه طرد'}\n\n👤 المطرود: ${removedList}\n🔨 بواسطة: +${authorPhone}\n🏠 ${groupJid}`);

      if (!authorTrusted) {
        const authorIsAdmin = await isGroupAdmin(sock, groupJid, author);
        if (!authorIsAdmin) {
          try {
            await sock.groupParticipantsUpdate(groupJid, [author], 'remove');
            await sock.sendMessage(groupJid, {
              text: `⛔ @${authorPhone} تم طرده لطرده أعضاء بدون إذن`,
              mentions: [author],
            });
          } catch {}
        }
      }
    }
  });
}

void startBot();
