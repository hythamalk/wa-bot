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

  نتائج: {
    description: "عرض نتائج الكويز الحالي",
    handler: null,
  },

  الاقاب: {
    description: "عرض سجل الألقاب في المجموعة",
    handler: null,
  },

  العبارات: {
    description: "عرض العبارات المحفوظة",
    handler: null,
  },

  الاقاب: {
    description: "عرض سجل الألقاب في المجموعة",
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

  اونر: {
    description: "معرفة من هو المالك",
    handler: null,
  },

};

// أوامر الأدمن
export const ADMIN_COMMANDS = {

  كويز: {
    description: "ابدأ كويز في المجموعة",
    handler: null,
  },

  إيقاف: {
    description: "أوقف الكويز الحالي",
    handler: null,
  },

  "إضافة-سؤال": {
    description: "أضف سؤالاً — !إضافة-سؤال السؤال | خ1 | خ2 | خ3 | خ4 | رقم_الصحيح(1-4) | النقاط",
    handler: null,
  },

  لقب: {
    description: "سجّل لقب عضو — !لقب @المستخدم لقبه",
    handler: null,
  },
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
    description: "تفعيل/تعطيل الحماية من جهات الاتصال — !حماية تشغيل | إيقاف",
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

};
