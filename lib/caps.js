// lib/caps.js — الرصيد اليومي على الخادم (إصلاح ثغرة CHIBANI AI: الرصيد
// القديم كان في localStorage ويُتجاوز بمسح بيانات المتصفح).
// v1: عدادات في الذاكرة لكل هوية (مستخدم مسجَّل عبر Google أو بصمة جهاز
// للضيف). v1 صادق بحدوده: تُصفَّر عند إعادة تشغيل الخادم وكل نسخة لها
// عداداتها. للإنتاج: بدّل المتجر إلى D1/Turso (جدول daily_caps في
// db/schema.sql) أو Upstash Redis (مفتاح cap:<date>:<userKey> مع TTL).
//
// الحدود (من البحث 2026-12-01 — الحصة المجانية للمواقع كلها مشتركة بين
// كل المستخدمين، فالرصيد الفردي صغير عمداً):
export const FREE_DAILY_MESSAGES = 15; // رسائل/يوم للمجاني
export const PRO_DAILY_MESSAGES = 200; // رسائل/يوم لـ Pro
export const FREE_DAILY_IMAGES = 4; // صور/يوم للمجاني
export const FREE_DAILY_CHALLENGE_ATTEMPTS = 5; // محاولات/تحدٍّ/يوم

// بركة الموقع الكلية — Workers AI مجاناً: 10,000 Neuron/يوم ≈ 50–150
// محادثة/يوم للجميع (من البحث 2026-12-01). هذا هو الحدّ الحقيقي في وضع
// بلا مفاتيح: الرصيد الفردي (15/يوم) لا يعني شيئاً إن امتلأت البركة.
// آخر 40 طلباً من البركة محجوزة لمشتركي Pro (أولوية عند الازدحام).
export const POOL_DAILY_CALLS = 120; // استدعاء Workers AI/يوم للموقع كله
export const POOL_FREE_SHARE = 80; // المجانيون يستعملون حتى 80؛ الباقي لـ Pro
const pool = { date: '', count: 0 };

// يفحص ثم يزيد عداد البركة. يعيد { allowed, remaining, used, limit }.
export function checkPool(plan) {
  const today = todayKey();
  if (pool.date !== today) { pool.date = today; pool.count = 0; }
  const limit = plan === 'pro' ? POOL_DAILY_CALLS : POOL_FREE_SHARE;
  if (pool.count >= limit) return { allowed: false, remaining: 0, used: pool.count, limit };
  pool.count += 1;
  return { allowed: true, remaining: limit - pool.count, used: pool.count, limit };
}
export function poolUsage() {
  return { date: pool.date, used: pool.count, total: POOL_DAILY_CALLS, freeShare: POOL_FREE_SHARE };
}

const DAY = 24 * 3600 * 1000;
const store = new Map(); // key -> { count, resetAt }

function todayKey() {
  return new Date().toISOString().slice(0, 10); // UTC
}
function entry(key) {
  const now = Date.now();
  const e = store.get(key);
  if (!e || e.resetAt <= now) {
    const next = { count: 0, resetAt: now + DAY };
    store.set(key, next);
    return next;
  }
  return e;
}

// يفحص ثم يزيد (ذرّي في العملية الواحدة). يعيد { allowed, remaining, resetAt }.
export function checkAndIncrement(userKey, kind, limit) {
  const key = todayKey() + ':' + kind + ':' + userKey;
  const e = entry(key);
  if (e.count >= limit) return { allowed: false, remaining: 0, resetAt: e.resetAt, used: e.count };
  e.count += 1;
  return { allowed: true, remaining: limit - e.count, resetAt: e.resetAt, used: e.count };
}
export function usage(userKey, kind) {
  const key = todayKey() + ':' + kind + ':' + userKey;
  const e = store.get(key);
  return e ? e.count : 0;
}
// هوية الطلب: بريد المستخدم المسجَّل، وإلا بصمة الجهاز من كوكي void_device.
export function identityFromReq(req, session) {
  if (session?.user?.email) return 'user:' + session.user.email;
  const cookie = req.headers.get('cookie') || '';
  const m = cookie.match(/(?:^|;\s*)void_device=([^;]+)/);
  return 'guest:' + (m ? m[1] : 'unknown');
}
export function poolExhaustedMessage() {
  return 'انتهت حصة VOID المجانية اليوم — عُد غداً أو ارتقِ إلى Pro لمتابعة المحادثة بلا انقطاع.';
}
