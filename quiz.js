// =============================================
//  🎌 نظام الكويز - عربي أنمي
//  يعمل في المجموعات فقط
// =============================================

// ── بنك الأسئلة الافتراضي ──────────────────────────────────────────────────
export const DEFAULT_QUESTIONS = [
  {
    question: "ما هو الاسم الكامل لبطل أنمي ناروتو؟",
    options: ["ناروتو أوزوماكي", "ناروتو أوتشيها", "ناروتو هيوغا", "ناروتو ناميكازي"],
    answer: 0,
    points: 10,
  },
  {
    question: "في أنمي ون بيس، ما هو حلم لوفي؟",
    options: ["أن يصبح أقوى سيف", "أن يجد كنز ون بيس ويصبح ملك القراصنة", "أن يصبح أميرالاً", "أن يحمي قريته"],
    answer: 1,
    points: 10,
  },
  {
    question: "ما اسم فرقة الصيد في أنمي هنتر × هنتر؟",
    options: ["أكاتسوكي", "فرقة العنكبوت الوهمي", "فرقة الفجر", "فرقة الظل"],
    answer: 1,
    points: 15,
  },
  {
    question: "من هو مؤلف مانغا ون بيس؟",
    options: ["ماساشي كيشيموتو", "أيرو أوداتشي", "إيتشيرو أودا", "أكيرا توريياما"],
    answer: 2,
    points: 10,
  },
  {
    question: "ما القوة الخاصة بإيتاشي أوتشيها؟",
    options: ["راسينغان", "تسوكويومي وأمياتيراسو", "شيدوري", "هاشيوراما"],
    answer: 1,
    points: 15,
  },
  {
    question: "في أنمي ديمون سلاير، ما هو أسلوب تنفس تانجيرو الأساسي؟",
    options: ["تنفس الماء", "تنفس النار", "تنفس الشمس", "تنفس الرعد"],
    answer: 2,
    points: 15,
  },
  {
    question: "ما اسم التيتان الذي يمتلكه إيرين في هجوم العمالقة؟",
    options: ["تيتان المدره", "تيتان الهجوم", "تيتان المؤسس", "كل ما سبق"],
    answer: 3,
    points: 20,
  },
  {
    question: "من رسم أنمي دراغون بول؟",
    options: ["هاجيمي إيسايما", "أكيرا توريياما", "ماساشي كيشيموتو", "يوشيهيرو توغاشي"],
    answer: 1,
    points: 10,
  },
  {
    question: "ما هو اسم المدرسة في أنمي ماي هيرو أكاديميا؟",
    options: ["يوي-هاي", "نيزومو", "يواي-هاي", "كيتا"],
    answer: 0,
    points: 10,
  },
  {
    question: "في أنمي فيري تيل، ما اسم نادي المرتزقة الذي تنتمي إليه لوسي؟",
    options: ["نادي المعركة", "فيري تيل", "نادي النجوم", "الوحوش السبعة"],
    answer: 1,
    points: 10,
  },
  {
    question: "ما هو الاسم الحقيقي لـ 'ليلو' في أنمي ديث نوت؟",
    options: ["ميلو لولاين", "لورنزو لولاين", "ل لولاين", "لوك لولاين"],
    answer: 2,
    points: 15,
  },
  {
    question: "في أنمي سورد آرت أونلاين، ما اسم بطل الأنمي الحقيقي؟",
    options: ["أسونا", "كيريتو - كازوتو كيريغايا", "كلاين", "أيجيل"],
    answer: 1,
    points: 10,
  },
];

// ── إدارة حالة الكويز لكل مجموعة ─────────────────────────────────────────
// quizSessions: Map<groupJid, QuizSession>
export const quizSessions = new Map();

// QuizSession = {
//   questions: [...],       // قائمة الأسئلة المختلطة
//   current: 0,             // رقم السؤال الحالي
//   scores: Map<jid, {name, points}>,
//   timer: Timeout | null,
//   waitingAnswer: boolean,
//   startedBy: jid,
//   customQuestions: [],    // أسئلة أضافها الأدمن
// }

export function createSession(groupJid, startedBy, questionsPool) {
  const shuffled = [...questionsPool].sort(() => Math.random() - 0.5);
  const session = {
    questions: shuffled.slice(0, Math.min(10, shuffled.length)), // أقصى 10 أسئلة
    current: 0,
    scores: new Map(),
    timer: null,
    waitingAnswer: false,
    startedBy,
  };
  quizSessions.set(groupJid, session);
  return session;
}

export function getSession(groupJid) {
  return quizSessions.get(groupJid) || null;
}

export function endSession(groupJid) {
  const session = quizSessions.get(groupJid);
  if (session?.timer) clearTimeout(session.timer);
  quizSessions.delete(groupJid);
}

// بنك الأسئلة المخصص لكل مجموعة (يبقى بعد انتهاء الكويز)
const groupCustomQuestions = new Map();

export function getQuestionsPool(groupJid) {
  const custom = groupCustomQuestions.get(groupJid) || [];
  return [...DEFAULT_QUESTIONS, ...custom];
}

export function addCustomQuestion(groupJid, questionObj) {
  if (!groupCustomQuestions.has(groupJid)) groupCustomQuestions.set(groupJid, []);
  groupCustomQuestions.get(groupJid).push(questionObj);
}

// تنسيق سؤال للإرسال
export function formatQuestion(session) {
  const q = session.questions[session.current];
  const num = session.current + 1;
  const total = session.questions.length;
  const letters = ["أ", "ب", "ج", "د"];
  const optionsText = q.options.map((opt, i) => `${letters[i]}) ${opt}`).join("\n");
  return (
    `🎌 *كويز الأنمي~ السؤال ${num}/${total}*\n\n` +
    `❓ ${q.question}\n\n` +
    `${optionsText}\n\n` +
    `⭐ النقاط: *${q.points}*\n` +
    `⏳ _عندك 30 ثانية للإجابة، هيا~!_ 💫`
  );
}

// تنسيق لوحة النتائج
export function formatLeaderboard(session, title = "🏆 *النتائج النهائية~!*") {
  if (session.scores.size === 0) {
    return `${title}\n\nما أجاب أحد... ياامه يا ناس~! 😅`;
  }
  const sorted = [...session.scores.entries()]
    .sort((a, b) => b[1].points - a[1].points);

  const medals = ["🥇", "🥈", "🥉"];
  const rows = sorted.map(([, data], i) => {
    const medal = medals[i] || `${i + 1}.`;
    return `${medal} *${data.name}* — ${data.points} نقطة`;
  });

  return `${title}\n\n${rows.join("\n")}\n\n_شكراً للجميع على المشاركة~! 🌸_`;
}
