// =============================================
//  بوت واتساب - إدارة مجموعات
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
  getNickname, setNickname, deleteNickname, getAllNicknames,
  getPhrases, addPhrase, deletePhrase,
  isProtected, setProtection,
  isMuted, setMute,
} from "./store.js";

const PREFIX = "!";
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
        await sock.sendMessage(id, {
          text:
            `👋 *أهلاً وسهلاً!*\n\n` +
            `مرحباً @${participant.split("@")[0]} في المجموعة! 🎉\n\n` +
            `اكتب *!مساعدة* لترى الأوامر المتاحة.`,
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
        const hasContact =
          msg.message?.contactMessage ||
          msg.message?.contactsArrayMessage;

        if (hasContact && isProtected(jid)) {
          try {
            const meta = await sock.groupMetadata(jid);
            const groupName = (meta.subject || "").toLowerCase();
            if (!groupName.includes("work")) {
              // حذف الرسالة
              await sock.sendMessage(jid, { delete: msg.key });
              // طرد المرسل فوراً
              await sock.groupParticipantsUpdate(jid, [senderJid], "remove");
              // إشعار
              await sock.sendMessage(jid, {
                text:
                  `🚫 *تم طرد @${senderJid.split("@")[0]}*\n\n` +
                  `السبب: إرسال جهة اتصال ممنوع في هذه المجموعة!`,
                mentions: [senderJid],
              });
            }
          } catch (e) { console.error("خطأ حماية:", e); }
          continue;
        }
      }

      // ── كتم المجموعة ───────────────────────────────────────────────────
      if (isGroup && !isOwner && isMuted(jid)) {
        try {
          await sock.sendMessage(jid, { delete: msg.key });
        } catch {}
        continue;
      }

      const text = extractText(msg);
      if (!text) continue;
      const trimmed = text.trim();
      console.log(`[${jid}] ${msg.pushName || senderJid}: ${trimmed}`);

      if (!trimmed.startsWith(PREFIX)) continue;

      const fullCmd = trimmed.slice(PREFIX.length).trim();
      const parts = fullCmd.split(/\s+/);
      const cmd = parts[0];
      const args = parts.slice(1);

      // ── تحقق من "لقب اضافة" (أمر مكوّن من كلمتين) ─────────────────────
      const twoWordCmd = parts.slice(0, 2).join(" ");

      // ── أوامر المالك ───────────────────────────────────────────────────
      if (OWNER_COMMANDS[cmd] || cmd === "زرف" || cmd === "غضب" || cmd === "حذف" || cmd === "كتم") {
        if (!isOwner) continue;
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
      const isAdminCmd = ADMIN_COMMANDS[cmd] || twoWordCmd === "لقب اضافة";
      if (isAdminCmd) {
        if (!isGroup) continue;
        const admin = isOwner || await isGroupAdmin(sock, jid, senderJid);
        if (!admin) continue;
        const reply = await handleAdminCommand(sock, twoWordCmd === "لقب اضافة" ? twoWordCmd : cmd, args, msg, jid, senderJid);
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

  // ── اونر ─────────────────────────────────────────────────────────────
  if (cmd === "اونر") {
    return (
      `👑 *المالك*\n\n` +
      `المالك هو صاحب البوت والمسؤول الأول.\n` +
      `رقمه: *+${OWNER_NUMBER}*\n\n` +
      `_لا أحد يملك صلاحياته ولا يقدر يغير قوانينه._`
    );
  }

  // ── لقب (عرض لقب عضو) ────────────────────────────────────────────────
  if (cmd === "لقب") {
    if (!isGroup) return "⚠️ هذا الأمر للمجموعات فقط.";
    const mentioned = getMentionedJids(msg);
    if (!mentioned.length) return "⚠️ ذكّر العضو. مثال: *!لقب @اسم*";
    const target = mentioned[0];
    const nick = getNickname(jid, target);
    if (!nick) return `⚠️ @${target.split("@")[0]} ليس له لقب مسجّل بعد.`;
    return `🏷️ لقب @${target.split("@")[0]}: *${nick}*`;
  }

  // ── الاقاب ────────────────────────────────────────────────────────────
  if (cmd === "الاقاب") {
    if (!isGroup) return "⚠️ هذا الأمر للمجموعات فقط.";
    const list = getAllNicknames(jid);
    if (!list.length) return "📋 لا توجد ألقاب مسجّلة بعد.";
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

  // ── ايس ───────────────────────────────────────────────────────────────
  if (cmd === "ايس") {
    return (
      `❄️ *آيس - أسطورة الجليد* ❄️\n\n` +
      `_"أنا لست بطلاً... أنا مجرد رجل يفي بوعده"_\n\n` +
      `🔥 بورتاس دي آس — نجل الملك الأبيض\n` +
      `❄️ قائد فرقة وايت بيرد\n` +
      `💙 أخ لوفي الأكبر إلى الأبد\n\n` +
      `_"شكراً... لأنكم أحببتموني"_ 💙\n\n` +
      `━━━━━━━━━━━━━━━\n` +
      `🏴‍☠️ *آيس لن يُنسى أبداً* 🏴‍☠️`
    );
  }

  return null;
}

// ══════════════════════════════════════════
//  أوامر الأدمن
// ══════════════════════════════════════════
async function handleAdminCommand(sock, cmd, args, msg, groupJid, senderJid) {

  // ── لقب اضافة ────────────────────────────────────────────────────────
  if (cmd === "لقب اضافة") {
    const mentioned = getMentionedJids(msg);
    if (!mentioned.length) return "⚠️ ذكّر العضو واكتب لقبه. مثال: *!لقب اضافة @اسم سوبارو*";
    const target = mentioned[0];
    const nickname = args.slice(1).join(" ").replace(/@\S+/g, "").trim();
    if (!nickname) return "⚠️ اكتب اللقب بعد اسم العضو. مثال: *!لقب اضافة @اسم سوبارو*";
    setNickname(groupJid, target, nickname);
    return `✅ تم تسجيل لقب @${target.split("@")[0]} كـ: *${nickname}*`;
  }

  // ── إغلاق ────────────────────────────────────────────────────────────
  if (cmd === "إغلاق") {
    try {
      await sock.groupSettingUpdate(groupJid, "announcement");
      return "🔒 *تم إغلاق المجموعة*\nالكتابة متاحة للأدمن فقط.";
    } catch { return "⚠️ فشل الإغلاق. تأكد أن البوت أدمن."; }
  }

  // ── فتح ───────────────────────────────────────────────────────────────
  if (cmd === "فتح") {
    try {
      await sock.groupSettingUpdate(groupJid, "not_announcement");
      return "🔓 *تم فتح المجموعة*\nالكل يقدر يكتب الآن.";
    } catch { return "⚠️ فشل الفتح. تأكد أن البوت أدمن."; }
  }

  // ── طرد ───────────────────────────────────────────────────────────────
  if (cmd === "طرد") {
    const mentioned = getMentionedJids(msg);
    if (!mentioned.length) return "⚠️ ذكّر العضو. مثال: !طرد @اسم";
    try {
      await sock.groupParticipantsUpdate(groupJid, mentioned, "remove");
      return `✅ تم طرد ${mentioned.map(j => "@" + j.split("@")[0]).join(", ")}`;
    } catch { return "⚠️ فشل الطرد. تأكد أن البوت أدمن."; }
  }

  // ── ترقية ─────────────────────────────────────────────────────────────
  if (cmd === "ترقية") {
    const mentioned = getMentionedJids(msg);
    if (!mentioned.length) return "⚠️ ذكّر العضو. مثال: !ترقية @اسم";
    try {
      await sock.groupParticipantsUpdate(groupJid, mentioned, "promote");
      return `✅ تمت ترقية ${mentioned.map(j => "@" + j.split("@")[0]).join(", ")} إلى أدمن.`;
    } catch { return "⚠️ فشل الترقية. تأكد أن البوت أدمن."; }
  }

  // ── تخفيض ─────────────────────────────────────────────────────────────
  if (cmd === "تخفيض") {
    const mentioned = getMentionedJids(msg);
    if (!mentioned.length) return "⚠️ ذكّر العضو. مثال: !تخفيض @اسم";
    try {
      await sock.groupParticipantsUpdate(groupJid, mentioned, "demote");
      return `✅ تم تخفيض ${mentioned.map(j => "@" + j.split("@")[0]).join(", ")}.`;
    } catch { return "⚠️ فشل التخفيض. تأكد أن البوت أدمن."; }
  }

  // ── قبول ──────────────────────────────────────────────────────────────
  if (cmd === "قبول") {
    try {
      const result = await sock.groupRequestParticipantsList(groupJid);
      if (!result || result.length === 0) return "⚠️ لا يوجد أعضاء ينتظرون الموافقة.";
      const jids = result.map(r => r.jid);
      await sock.groupRequestParticipantsUpdate(groupJid, jids, "approve");
      return `✅ تم قبول *${jids.length}* عضو في المجموعة.`;
    } catch { return "⚠️ فشل القبول. تأكد أن البوت أدمن."; }
  }

  // ── حماية ─────────────────────────────────────────────────────────────
  if (cmd === "حماية") {
    const arg = args[0];
    if (!arg || (arg !== "تشغيل" && arg !== "إيقاف"))
      return "⚠️ استخدم: *!حماية تشغيل* أو *!حماية إيقاف*";
    const val = arg === "تشغيل";
    setProtection(groupJid, val);
    return val
      ? "🛡️ *تم تفعيل الحماية*\nأي شخص يرسل جهة اتصال سيُطرد فوراً."
      : "🔓 *تم تعطيل الحماية*";
  }

  // ── حذف رسالة ─────────────────────────────────────────────────────────
  if (cmd === "حذف") {
    const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const quotedKey = msg.message?.extendedTextMessage?.contextInfo;
    if (!quoted || !quotedKey?.stanzaId) return "⚠️ ردّ على الرسالة التي تريد حذفها ثم اكتب *!حذف*";
    try {
      await sock.sendMessage(groupJid, {
        delete: {
          remoteJid: groupJid,
          fromMe: false,
          id: quotedKey.stanzaId,
          participant: quotedKey.participant,
        },
      });
      return null;
    } catch { return "⚠️ فشل الحذف. تأكد أن البوت أدمن."; }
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
    if (!text) return "⚠️ اكتب العبارة. مثال: *!عبارة-جديدة ممنوع الإهانة*";
    addPhrase(jid, text, senderJid);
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

  // ── حذف رسالة (للمالك أيضاً) ─────────────────────────────────────────
  if (cmd === "حذف") {
    if (!isGroup) return "⚠️ هذا الأمر للمجموعات فقط.";
    const quotedKey = msg.message?.extendedTextMessage?.contextInfo;
    if (!quotedKey?.stanzaId) return "⚠️ ردّ على الرسالة التي تريد حذفها ثم اكتب *!حذف*";
    try {
      await sock.sendMessage(jid, {
        delete: {
          remoteJid: jid,
          fromMe: false,
          id: quotedKey.stanzaId,
          participant: quotedKey.participant,
        },
      });
      return null;
    } catch { return "⚠️ فشل الحذف. تأكد أن البوت أدمن."; }
  }

  // ── كتم ───────────────────────────────────────────────────────────────
  if (cmd === "كتم") {
    if (!isGroup) return "⚠️ هذا الأمر للمجموعات فقط.";
    const arg = args[0];
    if (!arg || (arg !== "تشغيل" && arg !== "إيقاف"))
      return "⚠️ استخدم: *!كتم تشغيل* أو *!كتم إيقاف*";
    const val = arg === "تشغيل";
    setMute(jid, val);
    return val
      ? "🔇 *تم تفعيل الكتم*\nكل رسائل الأعضاء ستُحذف فوراً.\nفقط المالك يقدر يكتب."
      : "🔊 *تم إلغاء الكتم*\nالأعضاء يقدرون يكتبون الآن.";
  }

  // ── زرف ───────────────────────────────────────────────────────────────
  if (cmd === "زرف") {
    if (!isGroup) return "⚠️ هذا الأمر للمجموعات فقط.";
    try {
      const meta = await sock.groupMetadata(jid);
      // ترقية المالك لأونر
      await sock.groupParticipantsUpdate(jid, [OWNER_JID], "promote");
      // طرد كل الأدمن (غير المالك)
      const admins = meta.participants.filter(
        p => (p.admin === "admin" || p.admin === "superadmin") && p.id !== OWNER_JID
      );
      if (admins.length > 0) {
        await sock.groupParticipantsUpdate(jid, admins.map(a => a.id), "demote");
      }
      return (
        `👑 *تمت عملية الزرف*\n\n` +
        `أنت الآن المتحكم الوحيد في المجموعة.\n` +
        `تم إزالة صلاحيات ${admins.length} أدمن.`
      );
    } catch (e) {
      console.error("خطأ زرف:", e);
      return "⚠️ فشلت العملية. تأكد أن البوت أدمن.";
    }
  }

  // ── غضب ───────────────────────────────────────────────────────────────
  if (cmd === "غضب") {
    if (!isGroup) return "⚠️ هذا الأمر للمجموعات فقط.";
    try {
      const meta = await sock.groupMetadata(jid);

      // إرسال رسالة النهاية أولاً
      await sock.sendMessage(jid, {
        text:
          `💢 *لقد حانت نهايتكم...* 💢\n\n` +
          `_"كنتم تظنون أنكم آمنون؟"_\n\n` +
          `⚡ لا رحمة. لا عودة. لا استثناء.\n\n` +
          `🔴 *تنفيذ الحكم الآن...*`,
      });

      // طرد كل الأعضاء ما عدا المالك والبوت
      const toKick = meta.participants.filter(
        p => p.id !== OWNER_JID && !p.id.includes("bot")
      );

      // طرد على دفعات (واتساب يمنع طرد أكثر من 5 مرة واحدة)
      for (let i = 0; i < toKick.length; i += 5) {
        const batch = toKick.slice(i, i + 5).map(p => p.id);
        try {
          await sock.groupParticipantsUpdate(jid, batch, "remove");
        } catch {}
        await new Promise(r => setTimeout(r, 1000));
      }

      // زرف بعد الطرد
      await sock.groupParticipantsUpdate(jid, [OWNER_JID], "promote");

      return `👑 *تمت العملية*\nتم طرد ${toKick.length} عضو وأنت الآن المتحكم الوحيد.`;
    } catch (e) {
      console.error("خطأ غضب:", e);
      return "⚠️ فشلت العملية. تأكد أن البوت أدمن.";
    }
  }

  return null;
}

// ── تشغيل البوت ──────────────────────────────────────────────────────────
console.log(`\nجاري تشغيل ${BOT_NAME}...`);
startBot().catch(console.error);
