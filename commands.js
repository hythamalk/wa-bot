// =============================================
//  أوامر البوت - عربي
// =============================================

// الأوامر العامة (للجميع)
export const PUBLIC_COMMANDS = {

  مساعدة: {
    description: "عرض قائمة الأوامر",
    handler: () => {
      const publicList = Object.entries(PUBLIC_COMMANDS)
        .map(([cmd, { description }]) => `╰┈➤ *!${cmd}* — ${description}`)
        .join("\n");
      const adminList = Object.entries(ADMIN_COMMANDS)
        .map(([cmd, { description }]) => `╰┈➤ *!${cmd}* — ${description}`)
        .join("\n");
      const ownerList = Object.entries(OWNER_COMMANDS)
        .map(([cmd, { description }]) => `╰┈➤ *!${cmd}* — ${description}`)
        .join("\n");
      return (
        `📋 *قائمة الأوامر*\n\n` +
        `👥 *أوامر عامة:*\n${publicList}\n\n` +
        `🔒 *أوامر الأدمن:*\n${adminList}\n\n` +
        `👑 *أوامر المالك:*\n${ownerList}`
      );
    },
  },

  الاقاب: {
    description: "عرض سجل الألقاب في المجموعة",
    handler: null,
  },

  لقب: {
    description: "عرض لقب عضو — !لقب @المستخدم",
    handler: null,
  },

  العبارات: {
    description: "عرض العبارات المحفوظة",
    handler: null,
  },

  اونر: {
    description: "معرفة من هو المالك",
    handler: null,
  },

  ايس: {
    description: "أسطورة آيس",
    handler: null,
  },

};

// أوامر الأدمن
export const ADMIN_COMMANDS = {

  "لقب اضافة": {
    description: "أضف لقب لعضو — !لقب اضافة @المستخدم لقبه",
    handler: null,
  },

  إغلاق: {
    description: "أغلق المجموعة (فقط الأدمن يكتبون)",
    handler: null,
  },

  فتح: {
    description: "افتح المجموعة (الكل يكتب)",
    handler: null,
  },

  طرد: {
    description: "طرد عضو — !طرد @المستخدم",
    handler: null,
  },

  ترقية: {
    description: "ترقية عضو لأدمن — !ترقية @المستخدم",
    handler: null,
  },

  تخفيض: {
    description: "إزالة صلاحيات أدمن — !تخفيض @المستخدم",
    handler: null,
  },

  قبول: {
    description: "قبول الأعضاء المنتظرين للانضمام",
    handler: null,
  },

  حماية: {
    description: "تفعيل/تعطيل الحماية — !حماية تشغيل | إيقاف",
    handler: null,
  },

  حذف: {
    description: "حذف رسالة (ردّ على الرسالة + !حذف)",
    handler: null,
  },

};

// أوامر المالك فقط
export const OWNER_COMMANDS = {

  "عبارة-جديدة": {
    description: "أضف عبارة — !عبارة-جديدة [النص]",
    handler: null,
  },

  "حذف-عبارة": {
    description: "احذف عبارة — !حذف-عبارة [الرقم]",
    handler: null,
  },

  "حذف-لقب": {
    description: "احذف لقب عضو — !حذف-لقب @العضو",
    handler: null,
  },

  حذف: {
    description: "حذف رسالة (ردّ على الرسالة + !حذف)",
    handler: null,
  },

  زرف: {
    description: "تصبح أونر المجموعة وتطرد كل الأدمن",
    handler: null,
  },

  غضب: {
    description: "⚠️ تطرد الكل وتزرف وتعلن النهاية",
    handler: null,
  },

  كتم: {
    description: "كتم المجموعة — !كتم تشغيل | إيقاف (كل رسالة تنحذف)",
    handler: null,
  },

};
