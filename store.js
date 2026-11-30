// =============================================
//  مخزن البيانات في الذاكرة
//  الألقاب + العبارات + الحماية
// =============================================

// ألقاب الأعضاء: Map<groupJid, Map<senderJid, nickname>>
export const nicknames = new Map();

// العبارات: Map<groupJid, [{id, text, addedBy, addedAt}]>
export const phrases = new Map();

// حالة الحماية: Map<groupJid, boolean>
export const protection = new Map();

// حالة الكتم: Map<groupJid, boolean>
export const muteState = new Map();

export function isMuted(groupJid) {
  return muteState.get(groupJid) === true;
}

export function setMute(groupJid, value) {
  muteState.set(groupJid, value);
}

// ── الألقاب ───────────────────────────────────────────────────────────────

export function getNickname(groupJid, senderJid) {
  return nicknames.get(groupJid)?.get(senderJid) || null;
}

export function setNickname(groupJid, senderJid, nickname) {
  if (!nicknames.has(groupJid)) nicknames.set(groupJid, new Map());
  nicknames.get(groupJid).set(senderJid, nickname);
}

export function deleteNickname(groupJid, senderJid) {
  nicknames.get(groupJid)?.delete(senderJid);
}

export function getAllNicknames(groupJid) {
  const map = nicknames.get(groupJid);
  if (!map || map.size === 0) return [];
  return [...map.entries()].map(([jid, nick]) => ({ jid, nick }));
}

// ── العبارات ──────────────────────────────────────────────────────────────

export function getPhrases(groupJid) {
  return phrases.get(groupJid) || [];
}

export function addPhrase(groupJid, text, addedBy) {
  if (!phrases.has(groupJid)) phrases.set(groupJid, []);
  const list = phrases.get(groupJid);
  const id = Date.now();
  list.push({ id, text, addedBy, addedAt: new Date().toISOString() });
  return id;
}

export function deletePhrase(groupJid, id) {
  if (!phrases.has(groupJid)) return false;
  const before = phrases.get(groupJid).length;
  phrases.set(groupJid, phrases.get(groupJid).filter(p => p.id !== Number(id)));
  return phrases.get(groupJid).length < before;
}

// ── الحماية ───────────────────────────────────────────────────────────────

export function isProtected(groupJid) {
  return protection.get(groupJid) === true;
}

export function setProtection(groupJid, value) {
  protection.set(groupJid, value);
}
