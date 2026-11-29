// =============================================
//  بوت واتساب - إدارة مجموعات + كويز
//  تشغيل: node index.js
// =============================================

import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  isJidBroadcast,
} from "@whiskeysockets/baileys";
import { Boom } from "@hapi/boom";
import pino from "pino";

import { PUBLIC_COMMANDS, ADMIN_COMMANDS, OWNER_COMMANDS } from "./commands.js";
import {
  createSession, getSession, endSession,
  getQuestionsPool, addCustomQuestion,
  formatQuestion, formatLeaderboard,
} from "./quiz.js";
import {
  getNickname, setNickname, deleteNickname, getAllNicknames,
  getPhrases, addPhrase, deletePhrase,
  isProtected, setProtection,
} from "./store.js";

const PREFIX = "!";
const QUIZ_TIMEOUT_MS = 30_000;
const BOT_NAME = "بوت الإدارة";

const OWNER_NUMBER = process.env.OWNER_NUMBER || "963951714659";
const OWNER_JID = OWNER_NUMBER + "@s.whatsapp.net";

const logger = pino({ level: "silent" });

// ── هل المرسل أدمن؟ ──────────────────────────────────────────────────────
async function isGroupAdmin(sock, groupJid, participantJid) {
  try {
    const meta = await sock.groupMetadata(groupJid);
    return meta.participants.some(
      p => p.id === participantJid &&
           (p.admin === "admin" || p.admin === "superadmin")
    );
  } catch { return false; }
}

// ── استخراج المذكورين ─────────────────────────────────────────────────────
function getMentionedJids(msg) {
  return (
    msg.message?.extendedTextMessage?.contextInfo?.mentionedJid ||
    msg.message?.conversation?.match(/@(\d+)/g)?.map(m => m.slice(1) + "@s.whatsapp.net") ||
    []
  );
}

// ── استخراج النص ─────────────────────────────────────────────────────────
function extractText(msg) {
  const m = msg.message;
  return (
    m?.conversation ||
    m?.extendedTextMessage?.text ||
    m?.imageMessage?.caption ||
    m?.videoMessage?.caption ||
    ""
  );
}

// ── إرسال السؤال التالي ───────────────────────────────────────────────────
async function sendNextQuestion(sock, groupJid) {
  const session = getSession(groupJid);
  if (!session) return;

  if (session.current >= session.questions.length) {
    const board = formatLeaderboard(session, "🏆 *انتهى الكويز! النتائج النهائية:*");
    endSession(groupJid);
    await sock.sendMessage(groupJid, { text: board });
    return;
  }

  session.waitingAnswer = true;
  await sock.sendMessage(groupJid, { text: formatQuestion(session) });

  const questionIndex = session.current;
  session.timer = setTimeout(async () => {
    const s = getSession(groupJid);
    if (!s || s.current !== questionIndex) return;
    const correctIdx = s.questions[s.current].answer;
    const letters = ["أ", "ب", "ج", "د"];
    const correctText = s.questions[s.current].options[correctIdx];
    s.waitingAnswer = false;
    s.current++;
    await sock.sendMessage(groupJid, {
      text: `⏰ *انتهى الوقت!*\n\nالإجابة الصحيحة: *${letters[correctIdx]}) ${correctText}*\n\nننتقل للسؤال التالي...`,
    });
    setTimeout(() => sendNextQuestion(sock, groupJid), 2000);
  }, QUIZ_TIMEOUT_MS);
}

// ══════════════════════════════════════════
//  البوت الرئيسي
// ══════════════════════════════════════════
async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState("./sessions");
  const { version } = await fetchLatestBaileysVersion();
  const PHONE = process.env.PHONE_NUMBER || "";

  const sock = makeWASocket({
    version, logger,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    printQRInTerminal: false,
    browser: [BOT_NAME, "Chrome", "1.0.0"],
  });

  // Pairing Code
  if (!state.creds.registered && PHONE) {
    setTimeout(async () => {
      const code = await sock.requestPairingCode(PHONE);
      console.log(`\n==============================`);
      console.log(`كود الربط: ${code}`);
      console.log(`==============================\n`);
    }, 3000);
  }

  sock.ev.on("connection.update", ({ connection, lastDisconnect }) => {
    if (connection === "close") {
      const reason = new Boom(lastDisconnect?.error)?.output?.statusCode;
      if (reason === DisconnectReason.loggedOut) {
        console.log("تم تسجيل الخروج.");
      } else {
        console.log(`انقطع الاتصال (${reason}). جاري إعادة الاتصال...`);
        startBot();
      }
    }
    if (connection === "open") console.log(`\n✅ ${BOT_NAME} متصل وجاهز!\n`);
  });

  sock.ev.on("creds.update", saveCreds);

  // ── استقبال الأعضاء الجدد ──────────────────────────────────────────────
  sock.ev.on("group-participants.update", async ({ id, participants, action }) => {
    if (action !== "add") return;
    for (const participant of participants) {
      try {
        const name = participant.split("@")[0];
        await sock.sendMessage(id, {
          text:
            `👋 *أهلاً وسهلاً!*\n\n` +
            `مرحباً @${name} في المجموعة! 🎉\n\n` +
            `اكتب *!مساعدة* لترى الأوامر المتاحة.\n` +
            `سجّل لقبك بـ *!لقب [لقبك]*`,
          mentions: [participant],
        });
      } catch (e) { console.error("خطأ ترحيب:", e); }
    }
  });

  // ── معالج الرسائل ──────────────────────────────────────────────────────
  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;

    for (const msg of messages) {
      if (!msg.message || isJidBroadcast(msg.key.remoteJid)) continue;
      if (msg.key.remoteJid === "status@broadcast") continue;

      const jid = msg.key.remoteJid;
      const isGroup = jid.endsWith("@g.us");
      const senderJid = isGroup
        ? (msg.key.participant || msg.participant)
        : jid;

      if (msg.key.fromMe && senderJid !== OWNER_JID) continue;

      const isOwner = senderJid === OWNER_JID;

      // ── حماية جهات الاتصال ─────────────────────────────────────────────
      if (isGroup && !isOwner) {
        const hasContact = msg.message?.contactMessage || msg.message?.contactsArrayMessage;
        if (hasContact && isProtected(jid)) {
          try {
            // تحقق أن اسم المجموعة لا يحتوي على "work"
            const meta = await sock.groupMetadata(jid);
            const groupName = (meta.subject || "").toLowerCase();
            if (!groupName.includes("work")) {
              await sock.sendMessage(jid, {
                text: `⚠️ *تحذير!*\n\n@${senderJid.split("@")[0]} ممنوع إرسال جهات الاتصال في هذه المجموعة! 🚫`,
                mentions: [senderJid],
              });
              // محاولة حذف الرسالة
              await sock.sendMessage(jid, { delete: msg.key });
            }
          } catch (e) { console.error("خطأ حماية:", e); }
          continue;
        }
      }

      const text = extractText(msg);
      if (!text) continue;
      const trimmed = text.trim();
      console.log(`[${jid}] ${msg.pushName || senderJid}: ${trimmed}`);

      // ── إجابة كويز ─────────────────────────────────────────────────────
      if (isGroup) {
        const session = getSession(jid);
        if (session?.waitingAnswer) {
          const handled = await handleQuizAnswer(sock, msg, jid, senderJid, trimmed, session);
          if (handled) continue;
        }
      }

      if (!trimmed.startsWith(PREFIX)) continue;

      const [rawCmd, ...args] = trimmed.slice(PREFIX.length).trim().split(/\s+/);
      const cmd = rawCmd;

      // ── أوامر المالك ───────────────────────────────────────────────────
      if (OWNER_COMMANDS[cmd]) {
        if (!isOwner) continue; // صمت تام لغير المالك
        const reply = await handleOwnerCommand(sock, cmd, args, msg, jid, senderJid, isGroup);
        if (reply) await sock.sendMessage(jid, { text: reply }, { quoted: msg });
        continue;
      }

      // ── أوامر عامة ─────────────────────────────────────────────────────
      if (PUBLIC_COMMANDS[cmd]) {
        const reply = await handlePublicCommand(sock, cmd, args, msg, jid, senderJid, isGroup, isOwner);
        if (reply) await sock.sendMessage(jid, { text: reply }, { quoted: msg });
        continue;
      }

      // ── أوامر الأدمن ───────────────────────────────────────────────────
      if (ADMIN_COMMANDS[cmd]) {
        if (!isGroup) continue;
        const admin = isOwner || await isGroupAdmin(sock, jid, senderJid);
        if (!admin) continue;
        const reply = await handleAdminCommand(sock, cmd, args, msg, jid, senderJid);
        if (reply) await sock.sendMessage(jid, { text: reply }, { quoted: msg });
        continue;
      }
    }
  });
}

// ══════════════════════════════════════════
//  أوامر عامة
// ══════════════════════════════════════════
async function handlePublicCommand(sock, cmd, args, msg, jid, senderJid, isGroup, isOwner) {

  if (cmd === "مساعدة") return PUBLIC_COMMANDS.مساعدة.handler();

  if (cmd === "نتائج") {
    if (!isGroup) return "⚠️ هذا الأمر للمجموعات فقط.";
    const session = getSession(jid);
    if (!session) return "⚠️ لا يوجد كويز نشط الآن.";
    return formatLeaderboard(session, "📊 *النتائج الحالية:*");
  }

  // ── اونر ─────────────────────────────────────────────────────────────
  if (cmd === "اونر") {
    return (
      `👑 *المالك*\n\n` +
      `المالك هو صاحب البوت والمسؤول الأول عن المجموعة.\n` +
      `رقمه: *+${OWNER_NUMBER}*\n\n` +
      `_لا أحد يملك صلاحياته ولا يقدر يغير قوانينه._`
    );
  }

  // ── لقب ──────────────────────────────────────────────────────────────
  if (cmd === "لقب") {
    if (!isGroup) return "⚠️ هذا الأمر للمجموعات فقط.";
    const nickname = args.join(" ").trim();
    if (!nickname) return "⚠️ اكتب لقبك بعد الأمر. مثال: *!لقب سوبارو*";

    // المالك يقدر يغير لقبه دائماً
    if (!isOwner) {
      const existing = getNickname(jid, senderJid);
      if (existing) {
        return `⚠️ لقبك مسجّل مسبقاً: *${existing}*\nتواصل مع المالك لتغييره.`;
      }
    }

    setNickname(jid, senderJid, nickname);
    const name = msg.pushName || senderJid.split("@")[0];
    return `✅ تم تسجيل لقب *${name}* كـ: *${nickname}* 🎉`;
  }
  // ── الاقاب ────────────────────────────────────────────────────────────
  if (cmd === "الاقاب") {
    if (!isGroup) return "⚠️ هذا الأمر للمجموعات فقط.";
    const list = getAllNicknames(jid);
    if (!list.length) return "📋 لا توجد ألقاب مسجّلة بعد.\nسجّل لقبك بـ *!لقب [لقبك]*";
    const rows = list.map((n, i) => `${i + 1}. *${n.nick}* — @${n.jid.split("@")[0]}`);
    return `📋 *سجل الألقاب*\n\n${rows.join("\n")}`;
  }

  // ── العبارات ──────────────────────────────────────────────────────────
  if (cmd === "العبارات") {
    if (!isGroup) return "⚠️ هذا الأمر للمجموعات فقط.";
    const list = getPhrases(jid);
    if (!list.length) return "📝 لا توجد عبارات محفوظة بعد.";
    const rows = list.map((p, i) => `${i + 1}. ${p.text}`);
    return `📝 *العبارات المحفوظة*\n\n${rows.join("\n")}`;
  }

  return null;
}

// ══════════════════════════════════════════
//  أوامر الأدمن
// ══════════════════════════════════════════
async function handleAdminCommand(sock, cmd, args, msg, groupJid, senderJid) {

  if (cmd === "كويز") {
    if (getSession(groupJid)) return "⚠️ الكويز شغّال بالفعل. استخدم *!إيقاف* أولاً.";
    const pool = getQuestionsPool(groupJid);
    createSession(groupJid, senderJid, pool);
    await sock.sendMessage(groupJid, {
      text:
        `🎯 *الكويز بيبدأ!*\n\n` +
        `عدد الأسئلة: *${Math.min(10, pool.length)}*\n` +
        `طريقة الإجابة: أرسل *أ* أو *ب* أو *ج* أو *د*\n` +
        `⏳ مدة كل سؤال: *30 ثانية*\n\n` +
        `_يبدأ بعد 5 ثوانٍ..._`,
    });
    setTimeout(() => sendNextQuestion(sock, groupJid), 5000);
    return null;
  }

  if (cmd === "إيقاف") {
    const session = getSession(groupJid);
    if (!session) return "⚠️ لا يوجد كويز نشط الآن.";
    const board = formatLeaderboard(session, "🛑 *توقف الكويز. النتائج حتى الآن:*");
    endSession(groupJid);
    return board;
  }

  if (cmd === "إضافة-سؤال") {
    const full = args.join(" ");
    const parts = full.split("|").map(s => s.trim());
    if (parts.length < 7) {
      return (
        `⚠️ *الصيغة:*\n` +
        `!إضافة-سؤال السؤال | خ1 | خ2 | خ3 | خ4 | رقم_الصحيح | النقاط\n\n` +
        `*مثال:*\n!إضافة-سؤال ما عاصمة اليابان؟ | طوكيو | أوساكا | كيوتو | ناغويا | 1 | 10`
      );
    }
    const [question, o1, o2, o3, o4, answerStr, pointsStr] = parts;
    const answerIdx = parseInt(answerStr) - 1;
    const points = parseInt(pointsStr) || 10;
    if (isNaN(answerIdx) || answerIdx < 0 || answerIdx > 3)
      return "⚠️ رقم الإجابة الصحيحة لازم يكون من 1 إلى 4.";
    addCustomQuestion(groupJid, { question, options: [o1, o2, o3, o4], answer: answerIdx, points });
    return `✅ *تمت إضافة السؤال*\n\n❓ ${question}\nالإجابة: *${["أ","ب","ج","د"][answerIdx]}) ${[o1,o2,o3,o4][answerIdx]}*\n⭐ النقاط: *${points}*`;
  }

  if (cmd === "إغلاق") {
    try {
      await sock.groupSettingUpdate(groupJid, "announcement");
      return "🔒 *تم إغلاق المجموعة*\nالكتابة متاحة للأدمن فقط.";
    } catch { return "⚠️ فشل الإغلاق. تأكد أن البوت أدمن."; }
  }

  if (cmd === "فتح") {
    try {
      await sock.groupSettingUpdate(groupJid, "not_announcement");
      return "🔓 *تم فتح المجموعة*\nالكل يقدر يكتب الآن.";
    } catch { return "⚠️ فشل الفتح. تأكد أن البوت أدمن."; }
  }

  if (cmd === "طرد") {
    const mentioned = getMentionedJids(msg);
    if (!mentioned.length) return "⚠️ ذكّر العضو. مثال: !طرد @اسم";
    try {
      await sock.groupParticipantsUpdate(groupJid, mentioned, "remove");
      return `✅ تم طرد ${mentioned.map(j => "@" + j.split("@")[0]).join(", ")}`;
    } catch { return "⚠️ فشل الطرد. تأكد أن البوت أدمن."; }
  }

  if (cmd === "ترقية") {
    const mentioned = getMentionedJids(msg);
    if (!mentioned.length) return "⚠️ ذكّر العضو. مثال: !ترقية @اسم";
    try {
      await sock.groupParticipantsUpdate(groupJid, mentioned, "promote");
      return `✅ تمت ترقية ${mentioned.map(j => "@" + j.split("@")[0]).join(", ")} إلى أدمن.`;
    } catch { return "⚠️ فشل الترقية. تأكد أن البوت أدمن."; }
  }

  if (cmd === "تخفيض") {
    const mentioned = getMentionedJids(msg);
    if (!mentioned.length) return "⚠️ ذكّر العضو. مثال: !تخفيض @اسم";
    try {
      await sock.groupParticipantsUpdate(groupJid, mentioned, "demote");
      return `✅ تم تخفيض ${mentioned.map(j => "@" + j.split("@")[0]).join(", ")}.`;
    } catch { return "⚠️ فشل التخفيض. تأكد أن البوت أدمن."; }
  }

  // ── لقب (أدمن يسجل لقب عضو) ─────────────────────────────────────────
  if (cmd === "لقب") {
    if (!isGroup) return "⚠️ هذا الأمر للمجموعات فقط.";
    const mentioned = getMentionedJids(msg);
    if (!mentioned.length) return "⚠️ ذكّر العضو واكتب لقبه. مثال: *!لقب @اسم سوبارو*";
    const target = mentioned[0];
    // اللقب هو كل شيء بعد المذكور
    const nickname = args.slice(1).join(" ").trim() || args.join(" ").replace(/@\S+/, "").trim();
    if (!nickname) return "⚠️ اكتب اللقب بعد اسم العضو. مثال: *!لقب @اسم سوبارو*";
    setNickname(groupJid, target, nickname);
    return `✅ تم تسجيل لقب @${target.split("@")[0]} كـ: *${nickname}*`;
  }

  // ── قبول الأعضاء المنتظرين ───────────────────────────────────────────
  if (cmd === "قبول") {    try {
      const result = await sock.groupRequestParticipantsList(groupJid);
      if (!result || result.length === 0)
        return "⚠️ لا يوجد أعضاء ينتظرون الموافقة.";
      const jids = result.map(r => r.jid);
      await sock.groupRequestParticipantsUpdate(groupJid, jids, "approve");
      return `✅ تم قبول *${jids.length}* عضو في المجموعة.`;
    } catch (e) {
      console.error("خطأ قبول:", e);
      return "⚠️ فشل القبول. تأكد أن البوت أدمن وأن المجموعة تستخدم نظام الطلبات.";
    }
  }

  // ── حماية جهات الاتصال ───────────────────────────────────────────────
  if (cmd === "حماية") {
    const arg = args[0];
    if (!arg || (arg !== "تشغيل" && arg !== "إيقاف"))
      return "⚠️ استخدم: *!حماية تشغيل* أو *!حماية إيقاف*";
    const val = arg === "تشغيل";
    setProtection(groupJid, val);
    return val
      ? "🛡️ *تم تفعيل الحماية*\nسيتم حذف أي جهة اتصال ترسل في المجموعة."
      : "🔓 *تم تعطيل الحماية*\nيمكن الآن إرسال جهات الاتصال.";
  }

  return null;
}

// ══════════════════════════════════════════
//  أوامر المالك
// ══════════════════════════════════════════
async function handleOwnerCommand(sock, cmd, args, msg, jid, senderJid, isGroup) {

  // ── عبارة جديدة ──────────────────────────────────────────────────────
  if (cmd === "عبارة-جديدة") {
    if (!isGroup) return "⚠️ هذا الأمر للمجموعات فقط.";
    const text = args.join(" ").trim();
    if (!text) return "⚠️ اكتب العبارة بعد الأمر. مثال: *!عبارة-جديدة ممنوع الإهانة*";
    const id = addPhrase(jid, text, senderJid);
    return `✅ *تمت إضافة العبارة*\n\n📝 ${text}`;
  }

  // ── حذف عبارة ────────────────────────────────────────────────────────
  if (cmd === "حذف-عبارة") {
    if (!isGroup) return "⚠️ هذا الأمر للمجموعات فقط.";
    const list = getPhrases(jid);
    const num = parseInt(args[0]);
    if (isNaN(num) || num < 1 || num > list.length)
      return `⚠️ أدخل رقم العبارة. اكتب *!العبارات* لترى القائمة.`;
    const phrase = list[num - 1];
    deletePhrase(jid, phrase.id);
    return `✅ تم حذف العبارة رقم ${num}: _${phrase.text}_`;
  }

  // ── حذف لقب ──────────────────────────────────────────────────────────
  if (cmd === "حذف-لقب") {
    if (!isGroup) return "⚠️ هذا الأمر للمجموعات فقط.";
    const mentioned = getMentionedJids(msg);
    if (!mentioned.length) return "⚠️ ذكّر العضو. مثال: !حذف-لقب @اسم";
    const target = mentioned[0];
    const existing = getNickname(jid, target);
    if (!existing) return `⚠️ هذا العضو ليس له لقب مسجّل.`;
    deleteNickname(jid, target);
    return `✅ تم حذف لقب @${target.split("@")[0]} (*${existing}*).`;
  }

  return null;
}

// ══════════════════════════════════════════
//  معالجة إجابة الكويز
// ══════════════════════════════════════════
async function handleQuizAnswer(sock, msg, groupJid, senderJid, text, session) {
  const letters = ["أ", "ب", "ج", "د"];
  const numbers = ["1", "2", "3", "4"];
  const t = text.trim();
  let choiceIdx = -1;
  const letterIdx = letters.indexOf(t);
  const numIdx = numbers.indexOf(t);
  if (letterIdx !== -1) choiceIdx = letterIdx;
  else if (numIdx !== -1) choiceIdx = numIdx;
  else return false;

  const question = session.questions[session.current];
  const senderName = msg.pushName || senderJid.split("@")[0];
  if (!session.scores.has(senderJid))
    session.scores.set(senderJid, { name: senderName, points: 0 });

  if (choiceIdx === question.answer) {
    if (session.timer) clearTimeout(session.timer);
    session.waitingAnswer = false;
    session.scores.get(senderJid).points += question.points;
    const totalPoints = session.scores.get(senderJid).points;
    await sock.sendMessage(groupJid, {
      text: `✅ *إجابة صحيحة!*\n\nأحسنت *${senderName}*! +${question.points} نقطة\nمجموع نقاطك: *${totalPoints}*`,
    });
    session.current++;
    setTimeout(() => sendNextQuestion(sock, groupJid), 2000);
  } else {
    await sock.sendMessage(groupJid, {
      text: `❌ إجابة خاطئة، *${senderName}*. حاول مرة أخرى أو انتظر شخصاً آخر.`,
    }, { quoted: msg });
  }
  return true;
}

// ── تشغيل البوت ──────────────────────────────────────────────────────────
console.log(`\nجاري تشغيل ${BOT_NAME}...`);
startBot().catch(console.error);
