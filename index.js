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
import fs from "node:fs";

import { PUBLIC_COMMANDS, ADMIN_COMMANDS } from "./commands.js";
import {
  createSession,
  getSession,
  endSession,
  getQuestionsPool,
  addCustomQuestion,
  formatQuestion,
  formatLeaderboard,
} from "./quiz.js";

const PREFIX = "!";
const QUIZ_TIMEOUT_MS = 30_000; // 30 ثانية لكل سؤال
const BOT_NAME = "بوت الإدارة";

process.on("unhandledRejection", e => console.error("unhandledRejection:", e?.message || e));

// رقم المالك — هو الوحيد اللي يقدر يشغّل أوامر المالك
const OWNER_NUMBER = process.env.OWNER_NUMBER || "963951714659";
const OWNER_JID = OWNER_NUMBER + "@s.whatsapp.net";

const logger = pino({ level: process.env.LOG_LEVEL || "warn" });

// ── هل المرسل أدمن في المجموعة؟ ─────────────────────────────────────────
async function isGroupAdmin(sock, groupJid, participantJid) {
  try {
    const meta = await sock.groupMetadata(groupJid);
    return meta.participants.some(
      p => p.id === participantJid &&
           (p.admin === "admin" || p.admin === "superadmin")
    );
  } catch {
    return false;
  }
}

// ── استخراج الجهات المذكورة (@mentions) من الرسالة ───────────────────────
function getMentionedJids(msg) {
  return (
    msg.message?.extendedTextMessage?.contextInfo?.mentionedJid ||
    msg.message?.conversation?.match(/@(\d+)/g)?.map(m => m.slice(1) + "@s.whatsapp.net") ||
    []
  );
}

// ── إرسال السؤال التالي أو إنهاء الكويز ──────────────────────────────────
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

  // مؤقت 30 ثانية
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
      text:
        `⏰ *انتهى الوقت!*\n\n` +
        `الإجابة الصحيحة: *${letters[correctIdx]}) ${correctText}*\n\n` +
        `ننتقل للسؤال التالي...`,
    });

    setTimeout(() => sendNextQuestion(sock, groupJid), 2000);
  }, QUIZ_TIMEOUT_MS);
}

// ── البوت الرئيسي ─────────────────────────────────────────────────────────
// استرجاع الجلسة من متغير SESSION_B64 (JSON: اسم الملف ← المحتوى) إذا ما فيه جلسة محفوظة
function restoreSession() {
  if (!process.env.SESSION_B64 || fs.existsSync("./sessions/creds.json")) return;
  try {
    const files = JSON.parse(Buffer.from(process.env.SESSION_B64, "base64").toString("utf8"));
    fs.mkdirSync("./sessions", { recursive: true });
    for (const [name, content] of Object.entries(files)) {
      fs.writeFileSync(`./sessions/${name}`, content);
    }
    console.log("تم استرجاع الجلسة من SESSION_B64");
  } catch (e) {
    console.error("فشل استرجاع الجلسة:", e?.message || e);
  }
}

async function startBot() {
  restoreSession();
  const { state, saveCreds } = await useMultiFileAuthState("./sessions");
  const { version } = await fetchLatestBaileysVersion();

  // رقم الواتساب من متغيرات البيئة (بدون + أو مسافات)
  const PHONE = (process.env.PHONE_NUMBER || "").replace(/\D/g, "");

  const sock = makeWASocket({
    version,
    logger,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    printQRInTerminal: false,
    browser: [BOT_NAME, "Chrome", "1.0.0"],
  });

  // ── Pairing Code (بدل QR) ───────────────────────────────────────────────
  // الكود يُطلب فقط بعد ما يكون الاتصال جاهز (حدث qr)، وأي خطأ لا يوقف البوت.
  let pairingRequested = false;
  async function requestCode(qr) {
    if (!qr || pairingRequested || state.creds.registered || !PHONE) return;
    pairingRequested = true;
    try {
      const code = await sock.requestPairingCode(PHONE);
      console.log(`\n==============================`);
      console.log(`كود الربط: ${code}`);
      console.log(`==============================`);
      console.log(`واتساب ← الأجهزة المرتبطة ← ربط جهاز ← ربط برمز الهاتف`);
      console.log(`أدخل الكود خلال دقيقة: ${code}\n`);
    } catch (e) {
      console.error("فشل طلب كود الربط:", e?.message || e);
    }
  }

  // ── أحداث الاتصال ──────────────────────────────────────────────────────
  sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
    await requestCode(qr);
    if (connection === "close") {
      const reason = new Boom(lastDisconnect?.error)?.output?.statusCode;
      if (reason === DisconnectReason.loggedOut) {
        console.log("تم تسجيل الخروج. سيتم مسح الجلسة وطلب ربط جديد...");
        fs.rmSync("./sessions", { recursive: true, force: true });
      } else {
        console.log(`انقطع الاتصال (${reason}). جاري إعادة الاتصال...`);
      }
      setTimeout(startBot, 5000);
    }
    if (connection === "open") {
      console.log(`\n✅ ${BOT_NAME} متصل وجاهز!\n`);
    }
  });

  sock.ev.on("creds.update", saveCreds);

  // ── استقبال الأعضاء الجدد ──────────────────────────────────────────────
  sock.ev.on("group-participants.update", async ({ id, participants, action }) => {
    if (action !== "add") return;

    for (const participant of participants) {
      try {
        // جلب اسم العضو الجديد
        const name = participant.split("@")[0];
        await sock.sendMessage(id, {
          text:
            `👋 *أهلاً وسهلاً!*\n\n` +
            `مرحباً @${name} في المجموعة! 🎉\n\n` +
            `اكتب *!مساعدة* لترى الأوامر المتاحة.`,
          mentions: [participant],
        });
      } catch (e) {
        console.error("خطأ في رسالة الترحيب:", e);
      }
    }
  });

  // ── معالج الرسائل ──────────────────────────────────────────────────────
  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    console.log(`[upsert] type=${type} count=${messages.length} fromMe=${messages.map(m => !!m.key.fromMe).join(",")}`);
    // رسائل المالك من جواله تصل كنوع "append"؛ نقبلها فقط إذا كانت حديثة (تجاهل الأرشيف)
    if (type !== "notify" && type !== "append") return;

    for (const msg of messages) {
      if (!msg.message || isJidBroadcast(msg.key.remoteJid)) continue;
      if (type === "append") {
        const ts = Number(msg.messageTimestamp || 0);
        if (!msg.key.fromMe || Date.now() / 1000 - ts > 30) continue;
      }
      if (msg.key.remoteJid === "status@broadcast") continue;

      const jid = msg.key.remoteJid;
      const isGroup = jid.endsWith("@g.us");
      const senderJid = isGroup
        ? (msg.key.participant || msg.participant)
        : jid;

      // السماح لرسائل المالك فقط — تجاهل باقي الرسائل الصادرة
      if (msg.key.fromMe && senderJid !== OWNER_JID) continue;

      const text = extractText(msg);
      if (!text) continue;

      const trimmed = text.trim();
      console.log(`[${jid}] ${msg.pushName || senderJid}: ${trimmed}`);

      // ── معالجة إجابة كويز نشطة ─────────────────────────────────────────
      if (isGroup) {
        const session = getSession(jid);
        if (session?.waitingAnswer) {
          const handled = await handleQuizAnswer(sock, msg, jid, senderJid, trimmed, session);
          if (handled) continue;
        }
      }

      // ── معالجة الأوامر فقط ─────────────────────────────────────────────
      if (!trimmed.startsWith(PREFIX)) continue;

      const [rawCmd, ...args] = trimmed.slice(PREFIX.length).trim().split(/\s+/);
      const cmd = rawCmd;

      // أمر عام
      if (PUBLIC_COMMANDS[cmd]) {
        const reply = await handlePublicCommand(sock, cmd, args, msg, jid, isGroup);
        if (reply) await sock.sendMessage(jid, { text: reply }, { quoted: msg });
        continue;
      }

      // أمر أدمن
      if (ADMIN_COMMANDS[cmd]) {
        if (!isGroup) {
          // أوامر الأدمن للمجموعات فقط — صمت تام في الخاص
          continue;
        }
        // المالك يتجاوز كل الصلاحيات دائماً
        const isOwner = senderJid === OWNER_JID;
        const admin = isOwner || await isGroupAdmin(sock, jid, senderJid);
        if (!admin) continue;
        const reply = await handleAdminCommand(sock, cmd, args, msg, jid, senderJid);
        if (reply) await sock.sendMessage(jid, { text: reply }, { quoted: msg });
        continue;
      }

      // أمر غير معروف — تجاهل
    }
  });
}

// ── معالجة الأوامر العامة ────────────────────────────────────────────────
async function handlePublicCommand(sock, cmd, args, msg, jid, isGroup) {
  if (cmd === "مساعدة") {
    return PUBLIC_COMMANDS.مساعدة.handler();
  }

  if (cmd === "نتائج") {
    if (!isGroup) return "⚠️ هذا الأمر للمجموعات فقط.";
    const session = getSession(jid);
    if (!session) return "⚠️ لا يوجد كويز نشط الآن.";
    return formatLeaderboard(session, "📊 *النتائج الحالية:*");
  }

  return null;
}

// ── معالجة أوامر الأدمن ──────────────────────────────────────────────────
async function handleAdminCommand(sock, cmd, args, msg, groupJid, senderJid) {

  // ── كويز ────────────────────────────────────────────────────────────────
  if (cmd === "كويز") {
    if (getSession(groupJid)) {
      return "⚠️ الكويز شغّال بالفعل. استخدم *!إيقاف* لإيقافه أولاً.";
    }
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

  // ── إيقاف ───────────────────────────────────────────────────────────────
  if (cmd === "إيقاف") {
    const session = getSession(groupJid);
    if (!session) return "⚠️ لا يوجد كويز نشط الآن.";
    const board = formatLeaderboard(session, "🛑 *توقف الكويز. النتائج حتى الآن:*");
    endSession(groupJid);
    return board;
  }

  // ── إضافة سؤال ──────────────────────────────────────────────────────────
  if (cmd === "إضافة-سؤال") {
    const full = args.join(" ");
    const parts = full.split("|").map(s => s.trim());

    if (parts.length < 7) {
      return (
        `⚠️ *الصيغة الصحيحة:*\n` +
        `!إضافة-سؤال السؤال | خيار1 | خيار2 | خيار3 | خيار4 | رقم_الصحيح | النقاط\n\n` +
        `*مثال:*\n` +
        `!إضافة-سؤال ما عاصمة اليابان؟ | طوكيو | أوساكا | كيوتو | ناغويا | 1 | 10`
      );
    }

    const [question, o1, o2, o3, o4, answerStr, pointsStr] = parts;
    const answerIdx = parseInt(answerStr) - 1;
    const points = parseInt(pointsStr) || 10;

    if (isNaN(answerIdx) || answerIdx < 0 || answerIdx > 3) {
      return "⚠️ رقم الإجابة الصحيحة لازم يكون من 1 إلى 4.";
    }

    addCustomQuestion(groupJid, {
      question,
      options: [o1, o2, o3, o4],
      answer: answerIdx,
      points,
    });

    return (
      `✅ *تمت إضافة السؤال*\n\n` +
      `❓ ${question}\n` +
      `الإجابة الصحيحة: *${["أ","ب","ج","د"][answerIdx]}) ${[o1,o2,o3,o4][answerIdx]}*\n` +
      `⭐ النقاط: *${points}*`
    );
  }

  // ── إغلاق المجموعة ───────────────────────────────────────────────────────
  if (cmd === "إغلاق") {
    try {
      await sock.groupSettingUpdate(groupJid, "announcement"); // فقط الأدمن يكتبون
      return "🔒 *تم إغلاق المجموعة*\nالكتابة الآن متاحة للأدمن فقط.";
    } catch (e) {
      console.error("خطأ إغلاق:", e);
      return "⚠️ فشل إغلاق المجموعة. تأكد أن البوت أدمن.";
    }
  }

  // ── فتح المجموعة ─────────────────────────────────────────────────────────
  if (cmd === "فتح") {
    try {
      await sock.groupSettingUpdate(groupJid, "not_announcement"); // الكل يكتب
      return "🔓 *تم فتح المجموعة*\nالكل يقدر يكتب الآن.";
    } catch (e) {
      console.error("خطأ فتح:", e);
      return "⚠️ فشل فتح المجموعة. تأكد أن البوت أدمن.";
    }
  }

  // ── طرد عضو ──────────────────────────────────────────────────────────────
  if (cmd === "طرد") {
    const mentioned = getMentionedJids(msg);
    if (!mentioned.length) {
      return "⚠️ ذكّر العضو المراد طرده. مثال: !طرد @اسم";
    }
    try {
      await sock.groupParticipantsUpdate(groupJid, mentioned, "remove");
      const names = mentioned.map(j => "@" + j.split("@")[0]).join(", ");
      return `✅ تم طرد ${names} من المجموعة.`;
    } catch (e) {
      console.error("خطأ طرد:", e);
      return "⚠️ فشل الطرد. تأكد أن البوت أدمن.";
    }
  }

  // ── ترقية لأدمن ──────────────────────────────────────────────────────────
  if (cmd === "ترقية") {
    const mentioned = getMentionedJids(msg);
    if (!mentioned.length) {
      return "⚠️ ذكّر العضو المراد ترقيته. مثال: !ترقية @اسم";
    }
    try {
      await sock.groupParticipantsUpdate(groupJid, mentioned, "promote");
      const names = mentioned.map(j => "@" + j.split("@")[0]).join(", ");
      return `✅ تمت ترقية ${names} إلى أدمن.`;
    } catch (e) {
      console.error("خطأ ترقية:", e);
      return "⚠️ فشل الترقية. تأكد أن البوت أدمن.";
    }
  }

  // ── تخفيض من أدمن ────────────────────────────────────────────────────────
  if (cmd === "تخفيض") {
    const mentioned = getMentionedJids(msg);
    if (!mentioned.length) {
      return "⚠️ ذكّر الأدمن المراد تخفيضه. مثال: !تخفيض @اسم";
    }
    try {
      await sock.groupParticipantsUpdate(groupJid, mentioned, "demote");
      const names = mentioned.map(j => "@" + j.split("@")[0]).join(", ");
      return `✅ تم تخفيض ${names} من صلاحية الأدمن.`;
    } catch (e) {
      console.error("خطأ تخفيض:", e);
      return "⚠️ فشل التخفيض. تأكد أن البوت أدمن.";
    }
  }

  return null;
}

// ── معالجة إجابة الكويز ──────────────────────────────────────────────────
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

  if (!session.scores.has(senderJid)) {
    session.scores.set(senderJid, { name: senderName, points: 0 });
  }

  if (choiceIdx === question.answer) {
    if (session.timer) clearTimeout(session.timer);
    session.waitingAnswer = false;
    session.scores.get(senderJid).points += question.points;
    const totalPoints = session.scores.get(senderJid).points;

    await sock.sendMessage(groupJid, {
      text:
        `✅ *إجابة صحيحة!*\n\n` +
        `أحسنت *${senderName}*! +${question.points} نقطة\n` +
        `مجموع نقاطك: *${totalPoints}*`,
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

// ── استخراج النص من الرسالة ──────────────────────────────────────────────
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

// ── تشغيل البوت ──────────────────────────────────────────────────────────
console.log(`\nجاري تشغيل ${BOT_NAME}...`);
startBot().catch(console.error);
