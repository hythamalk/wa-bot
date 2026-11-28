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

      return (
        `📋 *قائمة الأوامر*\n\n` +
        `👥 *أوامر عامة:*\n${publicList}\n\n` +
        `🔒 *أوامر الأدمن:*\n${adminList}`
      );
    },
  },

  نتائج: {
    description: "عرض نتائج الكويز الحالي",
    handler: null, // يُعالج في index.js
  },

};

// أوامر الأدمن فقط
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

};
