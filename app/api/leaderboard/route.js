import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { identityFromReq } from '@/lib/caps';
import { top, rankOf } from '@/lib/leaderboard';

// GET /api/leaderboard — أعلى 100 لليوم + رتبتك.
// رتبتك: للمسجَّل ببريده، وللضيف بهوية جهازه (تعمل في وضع الضيف بلا OAuth).
// القراءة مخبأة 60 ثانية على مستوى المسار (انظر lib/leaderboard.js).
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

let cache = { date: '', at: 0, rows: [] };

// يخفي البريد في لوحة الصدارة: يعرض أول حرفين من الاسم + ••• (خصوصية).
// الضيف بلا بريد أصلاً: «ضيف-xxxx» (آخر 4 أحرف من معرّف الجهاز).
function maskHandle(userKey) {
  const raw = String(userKey || '').replace(/^user:/, '').replace(/^guest:/, '');
  if (String(userKey || '').startsWith('guest:')) {
    return 'ضيف-' + (raw.slice(-4) || '؟');
  }
  if (raw.startsWith('ضيف')) return raw;
  const local = raw.split('@')[0] || raw;
  return (local.slice(0, 2) || '؟') + '•••';
}

export async function GET(req) {
  const url = new URL(req.url);
  const date = url.searchParams.get('date') || new Date().toISOString().slice(0, 10);
  const now = Date.now();
  let rows = cache.rows;
  if (cache.date !== date || now - cache.at > 60000) {
    rows = await top(date, 100);
    cache = { date, at: now, rows };
  }
  let session = null;
  try { session = await getServerSession(authOptions); } catch {}
  // رتبتك بهوية الطلب: بريد المسجَّل، أو معرّف جهاز الضيف (وضع الضيف).
  // بلا كوكي جهاز (مباشرة عبر API) تعود «guest:unknown» ورتبتها null — لا عطل.
  const userKey = identityFromReq(req, session);
  const yourRank = await rankOf(date, userKey);
  const me = rows.find((r) => r.userKey === userKey);
  const yourPoints = me ? me.points : null;
  return NextResponse.json({
    date,
    top: rows.map((r) => ({ rank: r.rank, handle: maskHandle(r.userKey), points: r.points })),
    yourRank, yourPoints
  });
}
