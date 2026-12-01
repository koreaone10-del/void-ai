// lib/db.js — تجريد قاعدة البيانات.
// v1: محول ذاكرة (يعمل فوراً بلا أي إعداد) — كافٍ للاختبار والتطوير.
// للإنتاج: بدّل المحول إلى D1 (على Cloudflare) أو Turso (على Vercel) دون
// تغيير أي مسار API — كل المسارات تستدعي هذه الدوال فقط.
// ⚠️ حدّ صادق في v1: محول الذاكرة يُصفَّر عند إعادة تشغيل/نشر الخادم،
// وكل نسخة خادم لها ذاكرتها الخاصة. سجل TXID والرصيد اليومي الحقيقيان
// يحتاجان D1/Turso — انظر db/schema.sql وREADME.md.

// ---------- المحول: ذاكرة (v1) ----------
const mem = {
  usedTxids: new Map(), // txid -> { plan, email, usedAt }
  subscriptions: new Map(), // userKey -> { plan, expiresAt, txid }
  submissions: [], // { id, userKey, challengeId, date, code, passed, points, createdAt }
  challenges: new Map(), // date -> challenge row
  scores: new Map() // `${date}:${userKey}` -> points (أول نجاح فقط)
};

export const db = {
  async isTxidUsed(txid) { return mem.usedTxids.has(String(txid).toLowerCase()); },
  async markTxidUsed(txid, record) {
    mem.usedTxids.set(String(txid).toLowerCase(), { ...record, usedAt: Date.now() });
  },
  async getSubscription(userKey) { return mem.subscriptions.get(userKey) || null; },
  async setSubscription(userKey, sub) { mem.subscriptions.set(userKey, sub); },
  async getScore(date, userKey) { return mem.scores.get(date + ':' + userKey) || 0; },
  async addScore(date, userKey, points) {
    const k = date + ':' + userKey;
    const cur = mem.scores.get(k) || 0;
    mem.scores.set(k, cur + points);
    return cur + points;
  },
  async addSubmission(sub) {
    const row = { id: mem.submissions.length + 1, createdAt: Date.now(), ...sub };
    mem.submissions.push(row);
    return row;
  },
  async hasPassed(date, userKey, challengeId) {
    return mem.submissions.some((s) => s.date === date && s.userKey === userKey && s.challengeId === challengeId && s.passed);
  },
  async topScores(date, limit = 100) {
    const rows = [];
    for (const [k, points] of mem.scores) {
      if (k.startsWith(date + ':')) rows.push({ userKey: k.slice(date.length + 1), points });
    }
    return rows.sort((a, b) => b.points - a.points).slice(0, limit);
  },
  async rankOf(date, userKey) {
    const rows = await this.topScores(date, 100000);
    const i = rows.findIndex((r) => r.userKey === userKey);
    return i >= 0 ? i + 1 : null;
  },
  async countSubmissions(date, userKey, challengeId) {
    return mem.submissions.filter((s) => s.date === date && s.userKey === userKey && s.challengeId === challengeId).length;
  }
};

// ---------- محول D1/Turso (جاهز للتبديل) ----------
// نفّذ db/schema.sql على D1 أو Turso، ثم استبدل `db` أعلاه بمحول يستدعي:
//   D1: env.DB.prepare('SELECT ...').bind(...).first()/run()/all()
//   Turso: libsql client — `await client.execute({ sql, args })`
// الدوال هي نفسها؛ الاستعلامات المقابلة في db/schema.sql (تعليقات SQL).
// Upstash Redis للوحة الصدارة الحية: ZADD lb:<date> <points> <userKey> و
// ZREVRANGE — انظر lib/leaderboard.js.
