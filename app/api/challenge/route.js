import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, OAUTH_ENABLED } from '@/lib/auth';
import { db } from '@/lib/db';
import { getCloudflareAI } from '@/lib/cf';
import { identityFromReq, checkAndIncrement, checkPool, FREE_DAILY_CHALLENGE_ATTEMPTS } from '@/lib/caps';
import {
  todayChallenge, speedBonus, streakBonus, safetyCheck, judgePrompt, parseJudgeVerdict
} from '@/lib/challenges';
import { addPoints } from '@/lib/leaderboard';

// GET /api/challenge — تحدي اليوم (الاختبارات المخفية لا تُرسَل أبداً).
// POST /api/challenge — إرسال حل: فحص أمان → حد المحاولات → الحكم عبر
// ربط Workers AI (GLM 4.7 Flash، بلا مفتاح) → نقاط عند أول نجاح فقط.
// الهوية: عند تفعيل Google OAuth يتطلب تسجيل الدخول (هوية واحدة لكل
// مستخدم = منع الزراعة). في وضع الضيف (بلا OAuth) الهوية من كوكي الجهاز
// — تعمل فوراً، مع تحذير صادق: مسح الكوكيز ينشئ هوية جديدة، فالصدارة
// في وضع الضيف أقل موثوقية (انظر README).
// التحكيم يستهلك استدعاءً واحداً من بركة الموقع (10,000 Neuron/يوم).

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function today() { return new Date().toISOString().slice(0, 10); }

export async function GET() {
  const c = todayChallenge(today());
  const { hiddenTests, ...pub } = c;
  return NextResponse.json({ challenge: pub });
}

// استدعاء نموذج الحكم (غير متدفق، JSON) — ربط Workers AI بلا مفتاح.
// الحكم: GLM 4.7 Flash (الأقوى في الكتالوج بلا مفاتيح)، temperature 0.
// محلياً أو على Vercel لا يوجد ربط → رسالة صادقة (لا حكم وهمي).
async function judgeWithModel(prompt) {
  const ai = getCloudflareAI();
  if (!ai) {
    return { verdict: null, attempts: [{ judge: 'workers-ai', error: 'ربط Workers AI غير متاح — التحكيم يتطلب النشر على Cloudflare Pages.' }] };
  }
  try {
    const res = await Promise.race([
      ai.run('@cf/zai-org/glm-4.7-flash', {
        messages: [{ role: 'user', content: prompt }],
        temperature: 0,
        max_tokens: 512
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('انتهت مهلة الحكم (60 ثانية).')), 60000))
    ]);
    const text = typeof res?.response === 'string' ? res.response : '';
    const v = parseJudgeVerdict(text);
    if (v) return { verdict: v, judge: '@cf/zai-org/glm-4.7-flash' };
    return { verdict: null, attempts: [{ judge: 'workers-ai', error: 'حكم غير صالح JSON' }] };
  } catch (e) {
    return { verdict: null, attempts: [{ judge: 'workers-ai', error: String(e.message || e).slice(0, 160) }] };
  }
}

export async function POST(req) {
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'طلب غير صالح.' }, { status: 400 }); }
  const { code, challengeId } = body || {};
  if (typeof code !== 'string' || code.trim().length < 10 || code.length > 20000) {
    return NextResponse.json({ error: 'أرسل حلاً بين 10 و20,000 حرف.' }, { status: 400 });
  }
  let session = null;
  try { session = await getServerSession(authOptions); } catch {}
  // OAuth مفعّل → التحدي يتطلب Google (هوية واحدة = منع الزراعة).
  // OAuth معطّل (وضع الضيف) → الهوية من كوكي الجهاز (middleware.js).
  let userKey;
  if (OAUTH_ENABLED) {
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'سجّل الدخول بحساب Google أولاً للمشاركة في التحدي.', needsAuth: true }, { status: 401 });
    }
    userKey = 'user:' + session.user.email;
  } else {
    userKey = identityFromReq(req, session);
  }
  const date = today();
  const challenge = todayChallenge(date);
  if (challengeId && challengeId !== challenge.id) {
    return NextResponse.json({ error: 'هذا التحدي لم يعد تحدي اليوم.' }, { status: 400 });
  }
  const safe = safetyCheck(code);
  if (!safe.ok) {
    return NextResponse.json({ error: 'الحل يحتوي على أنماط غير مسموحة في التحدي (وصول للبيئة/شبكة).', matched: safe.matched }, { status: 400 });
  }
  const cap = checkAndIncrement(userKey, 'challenge:' + challenge.id, FREE_DAILY_CHALLENGE_ATTEMPTS);
  if (!cap.allowed) {
    return NextResponse.json({ error: 'انتهت محاولاتك لهذا التحدي اليوم (5 محاولات) — عُد غداً.', remaining: 0 }, { status: 429 });
  }
  if (await db.hasPassed(date, userKey, challenge.id)) {
    return NextResponse.json({ error: 'نجحت في هذا التحدي مسبقاً — أول نجاح فقط يُحتسب.', alreadyPassed: true }, { status: 409 });
  }
  // التحكيم يستهلك استدعاءً واحداً من بركة الموقع (10,000 Neuron/يوم)
  const pool = checkPool('free');
  if (!pool.allowed) {
    return NextResponse.json({ error: 'بركة الموقع اليومية ممتلئة — لا يمكن تحكيم الحل الآن، عُد غداً (لم تُحتسب محاولة).', remaining: cap.remaining }, { status: 429 });
  }
  const { verdict, judge, attempts } = await judgeWithModel(judgePrompt(challenge, code));
  if (!verdict) {
    return NextResponse.json({ error: 'تعذّر تحكيم الحل الآن — أعد المحاولة بعد قليل (لم تُحتسب نقطة).', attempts: attempts?.slice(0, 4) }, { status: 502 });
  }
  const row = await db.addSubmission({
    userKey, challengeId: challenge.id, date, code: code.slice(0, 20000),
    passed: verdict.passed, points: 0
  });
  if (!verdict.passed) {
    return NextResponse.json({
      passed: false, reason: verdict.reason, passedTests: verdict.passedTests,
      totalTests: verdict.totalTests, judge, remainingAttempts: cap.remaining
    });
  }
  const points = 100 + speedBonus(Date.now()) + streakBonus(0);
  const total = await addPoints(date, userKey, points);
  row.points = points;
  return NextResponse.json({
    passed: true, reason: verdict.reason, points, total, judge,
    breakdown: { base: 100, speed: speedBonus(Date.now()), streak: streakBonus(0) }
  });
}
