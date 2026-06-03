const URL_REGEX =
  /(?:https?:\/\/|www\.)[^\s<>\"']+|[a-zA-Z0-9-]+\.(com|net|org|io|co|me|ly|link|app|xyz|site|online|shop|store|gg|tv|live|chat)[^\s]*/gi;

export function containsLink(text: string): boolean {
  URL_REGEX.lastIndex = 0;
  return URL_REGEX.test(text);
}

// Spam tracker: key = `userId:groupId`, value = array of timestamps
const spamTracker = new Map<string, number[]>();
const SPAM_LIMIT = 5;
const SPAM_WINDOW_MS = 8000;

export function checkSpam(userId: string, groupId: string): boolean {
  const key = `${userId}:${groupId}`;
  const now = Date.now();
  const times = (spamTracker.get(key) ?? []).filter(
    t => now - t < SPAM_WINDOW_MS,
  );
  times.push(now);
  spamTracker.set(key, times);
  return times.length > SPAM_LIMIT;
}

export function resetSpam(userId: string, groupId: string): void {
  spamTracker.delete(`${userId}:${groupId}`);
}
