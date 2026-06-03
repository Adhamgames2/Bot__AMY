import type makeWASocket from '@whiskeysockets/baileys';
import { store } from './store.js';

type WASocket = ReturnType<typeof makeWASocket>;

export const COMMANDS_LIST = `🤖 *قائمة أوامر البوت — الكاملة*

━━━━━━━━━━━━━━━━━━━━━
🛡️ *حماية الجروب (مشرفين)*
━━━━━━━━━━━━━━━━━━━━━
.تفعيل — تفعيل الحماية الكاملة
.ايقاف — إيقاف الحماية
.حالة  — عرض حالة البوت في الجروب

━━━━━━━━━━━━━━━━━━━━━
🔒 *إدارة الجروب (مالك فقط)*
━━━━━━━━━━━━━━━━━━━━━
.قفل         — قفل الجروب (مشرفين فقط يبعتوا)
.فتح         — فتح الجروب للجميع
.اخلاء       — طرد كل الأعضاء العاديين
.ارقام اعضاء — أرقام الأعضاء العاديين (على الخاص)
.ارقام ادمن  — أرقام المشرفين (على الخاص)

━━━━━━━━━━━━━━━━━━━━━
👋 *الترحيب (مشرفين)*
━━━━━━━━━━━━━━━━━━━━━
.ترحيب تفعيل      — تفعيل رسالة الترحيب
.ترحيب ايقاف      — إيقاف الترحيب
.ترحيب [رسالة]    — تغيير رسالة الترحيب

━━━━━━━━━━━━━━━━━━━━━
⚠️ *التحذيرات (مشرفين)*
━━━━━━━━━━━━━━━━━━━━━
.تحذيرات @شخص       — عرض عدد تحذيرات عضو
.مسح تحذيرات @شخص  — مسح تحذيرات عضو (مالك فقط)

━━━━━━━━━━━━━━━━━━━━━
🔐 *الدخول بالباسورد (في الخاص)*
━━━━━━━━━━━━━━━━━━━━━
.دخول [الباسورد] — ابعتها في الخاص للبوت
                    للحصول على صلاحيات المالك

━━━━━━━━━━━━━━━━━━━━━
ℹ️ *عام*
━━━━━━━━━━━━━━━━━━━━━
.اوامر — هذه القائمة (على الخاص)

━━━━━━━━━━━━━━━━━━━━━
📋 *نظام العقوبات*
• تحذير 1/3 → مسح الرسالة + تحذير
• تحذير 2/3 → مسح + تحذير
• تحذير 3/3 → طرد تلقائي + إشعار للمالك

🚫 *ما يُحظر تلقائياً*
• الروابط • الشتائم • السبام • الملصقات`;

export async function handleCommand(
  sock: WASocket,
  groupJid: string,
  senderJid: string,
  text: string,
  ownerPhone: string,
  isOwnerOrTrusted: (phone: string) => boolean,
  isAdmin: boolean = false,
): Promise<void> {
  const senderPhone   = senderJid.split('@')[0]!;
  const isOwner       = isOwnerOrTrusted(senderPhone);
  const isAdminOrOwner = isAdmin || isOwner;
  const settings      = store.getGroup(groupJid);
  const lower         = text.trim().toLowerCase();

  // ─── .تفعيل (مشرف أو مالك) ─────────────────────────────────────────────
  if (lower === '.تفعيل' || lower === '.on') {
    if (!isAdminOrOwner) return;
    store.updateGroup(groupJid, { protectionEnabled: true });
    await sock.sendMessage(groupJid, {
      text: '✅ *تم تفعيل الحماية*\n\nالبوت يحمي الجروب من:\n🔗 الروابط\n🤬 الشتائم\n📨 السبام\n🖼️ الملصقات',
    });
    return;
  }

  // ─── .ايقاف (مشرف أو مالك) ─────────────────────────────────────────────
  if (lower === '.ايقاف' || lower === '.off') {
    if (!isAdminOrOwner) return;
    store.updateGroup(groupJid, { protectionEnabled: false });
    await sock.sendMessage(groupJid, {
      text: '🔴 *تم إيقاف الحماية*\n\nاكتب .تفعيل لتفعيلها مجدداً',
    });
    return;
  }

  // ─── .حالة (للجميع) ─────────────────────────────────────────────────────
  if (lower === '.حالة' || lower === '.status') {
    const prot    = settings.protectionEnabled ? '✅ مفعّلة' : '🔴 موقوفة';
    const welcome = settings.welcomeEnabled    ? '✅ مفعّل'  : '🔴 موقوف';
    await sock.sendMessage(groupJid, {
      text: `📊 *حالة البوت*\n\n🛡️ الحماية: ${prot}\n👋 الترحيب: ${welcome}`,
    });
    return;
  }

  // ─── .قفل (مشرف أو مالك) ───────────────────────────────────────────────
  if (lower === '.قفل' || lower === '.lock') {
    if (!isAdminOrOwner) return;
    try {
      await sock.groupSettingUpdate(groupJid, 'announcement');
      await sock.sendMessage(groupJid, {
        text: '🔒 *تم قفل الجروب*\n\nالمشرفون فقط يمكنهم الإرسال.\nاكتب .فتح لفتحه مجدداً.',
      });
    } catch {
      await sock.sendMessage(groupJid, { text: '❌ تعذّر القفل. اجعل البوت مشرفاً.' });
    }
    return;
  }

  // ─── .فتح (مشرف أو مالك) ───────────────────────────────────────────────
  if (lower === '.فتح' || lower === '.unlock') {
    if (!isAdminOrOwner) return;
    try {
      await sock.groupSettingUpdate(groupJid, 'not_announcement');
      await sock.sendMessage(groupJid, { text: '🔓 *تم فتح الجروب*\n\nالجميع يمكنهم الإرسال الآن.' });
    } catch {
      await sock.sendMessage(groupJid, { text: '❌ تعذّر الفتح. اجعل البوت مشرفاً.' });
    }
    return;
  }

  // ─── .اخلاء (مالك فقط) ──────────────────────────────────────────────────
  if ((lower === '.اخلاء' || lower === '.clear') && isOwner) {
    try {
      const meta     = await sock.groupMetadata(groupJid);
      const botPhone = (sock.user?.id ?? '').split(':')[0] ?? '';
      const regular  = meta.participants.filter(
        p => !p.admin && !p.id.startsWith(botPhone),
      );
      if (regular.length === 0) {
        await sock.sendMessage(groupJid, { text: 'ℹ️ لا يوجد أعضاء عاديون.' });
        return;
      }
      await sock.sendMessage(groupJid, {
        text: `⚠️ جاري الإخلاء... سيتم طرد ${regular.length} عضو.`,
      });
      const BATCH = 5;
      for (let i = 0; i < regular.length; i += BATCH) {
        const batch = regular.slice(i, i + BATCH).map(p => p.id);
        await sock.groupParticipantsUpdate(groupJid, batch, 'remove');
        await new Promise(r => setTimeout(r, 1500));
      }
      await sock.sendMessage(groupJid, {
        text: `✅ *تم إخلاء الجروب*\nتم طرد ${regular.length} عضو.`,
      });
    } catch {
      await sock.sendMessage(groupJid, { text: '❌ تعذّر الإخلاء. اجعل البوت مشرفاً.' });
    }
    return;
  }

  // ─── .ارقام اعضاء (مالك فقط) ────────────────────────────────────────────
  if ((lower === '.ارقام اعضاء' || lower === '.ارقام أعضاء') && isOwner) {
    try {
      const meta    = await sock.groupMetadata(groupJid);
      const regular = meta.participants.filter(p => !p.admin);
      if (regular.length === 0) {
        await sock.sendMessage(senderJid, { text: 'ℹ️ لا يوجد أعضاء عاديون.' });
        return;
      }
      const lines = regular.map((p, i) => `${i + 1}. +${p.id.split('@')[0] ?? ''}`);
      const msg   =
        `📋 *أرقام الأعضاء العاديين*\n` +
        `المجموعة: ${meta.subject}\nالعدد: ${regular.length}\n\n` +
        lines.join('\n');
      await sock.sendMessage(senderJid, { text: msg });
      await sock.sendMessage(groupJid, {
        text: `📩 تم إرسال أرقام الأعضاء (${regular.length}) على خاصك.`,
      });
    } catch {
      await sock.sendMessage(groupJid, { text: '❌ تعذّر جلب بيانات المجموعة.' });
    }
    return;
  }

  // ─── .ارقام ادمن (مالك فقط) ─────────────────────────────────────────────
  if ((lower === '.ارقام ادمن' || lower === '.ارقام أدمن') && isOwner) {
    try {
      const meta   = await sock.groupMetadata(groupJid);
      const admins = meta.participants.filter(p => !!p.admin);
      if (admins.length === 0) {
        await sock.sendMessage(senderJid, { text: 'ℹ️ لا يوجد مشرفون.' });
        return;
      }
      const lines = admins.map((p, i) => {
        const phone = p.id.split('@')[0] ?? '';
        const role  = p.admin === 'superadmin' ? '👑 مالك' : '🔰 مشرف';
        return `${i + 1}. +${phone} — ${role}`;
      });
      const msg =
        `🔰 *أرقام المشرفين*\n` +
        `المجموعة: ${meta.subject}\nالعدد: ${admins.length}\n\n` +
        lines.join('\n');
      await sock.sendMessage(senderJid, { text: msg });
      await sock.sendMessage(groupJid, {
        text: `📩 تم إرسال أرقام المشرفين (${admins.length}) على خاصك.`,
      });
    } catch {
      await sock.sendMessage(groupJid, { text: '❌ تعذّر جلب بيانات المجموعة.' });
    }
    return;
  }

  // ─── .ترحيب تفعيل (مشرف أو مالك) ──────────────────────────────────────
  if (lower === '.ترحيب تفعيل') {
    if (!isAdminOrOwner) return;
    store.updateGroup(groupJid, { welcomeEnabled: true });
    await sock.sendMessage(groupJid, { text: '✅ تم تفعيل رسالة الترحيب.' });
    return;
  }

  // ─── .ترحيب ايقاف (مشرف أو مالك) ───────────────────────────────────────
  if (lower === '.ترحيب ايقاف') {
    if (!isAdminOrOwner) return;
    store.updateGroup(groupJid, { welcomeEnabled: false });
    await sock.sendMessage(groupJid, { text: '🔴 تم إيقاف رسالة الترحيب.' });
    return;
  }

  // ─── .ترحيب [رسالة] (مشرف أو مالك) ─────────────────────────────────────
  if (text.startsWith('.ترحيب ') && text.length > 7) {
    if (!isAdminOrOwner) return;
    const newMsg = text.slice(7).trim();
    if (newMsg) {
      store.updateGroup(groupJid, { welcomeMessage: newMsg });
      await sock.sendMessage(groupJid, {
        text: `✅ تم تغيير رسالة الترحيب إلى:\n\n${newMsg}`,
      });
      return;
    }
  }

  // ─── .اوامر (للجميع) ─────────────────────────────────────────────────────
  if (lower === '.اوامر' || lower === '.help') {
    await sock.sendMessage(senderJid, { text: COMMANDS_LIST });
    await sock.sendMessage(groupJid, {
      text: `📩 تم إرسال قائمة الأوامر على خاصك يا @${senderPhone}`,
      mentions: [senderJid],
    });
    return;
  }

  // ─── .تحذيرات @mention (مشرف أو مالك) ──────────────────────────────────
  if (lower.startsWith('.تحذيرات')) {
    if (!isAdminOrOwner) return;
    const m = text.match(/@(\d+)/);
    if (m) {
      const targetPhone = m[1]!;
      const targetJid   = `${targetPhone}@s.whatsapp.net`;
      const count       = store.getWarnings(`${targetJid}:${groupJid}`);
      await sock.sendMessage(groupJid, {
        text: `⚠️ تحذيرات @${targetPhone}: ${count}/3`,
        mentions: [targetJid],
      });
    }
    return;
  }

  // ─── .مسح تحذيرات @mention (مالك فقط) ──────────────────────────────────
  if (lower.startsWith('.مسح تحذيرات') && isOwner) {
    const m = text.match(/@(\d+)/);
    if (m) {
      const targetPhone = m[1]!;
      const targetJid   = `${targetPhone}@s.whatsapp.net`;
      store.clearWarnings(`${targetJid}:${groupJid}`);
      await sock.sendMessage(groupJid, {
        text: `✅ تم مسح تحذيرات @${targetPhone}`,
        mentions: [targetJid],
      });
    }
    return;
  }
}
