// middleware.js — هوية الجهاز للضيوف: إن لم يحمل الطلب كوكي void_device،
// يضعه الخادم في الرد (سنة كاملة). بهذا يحصل كل ضيف على هوية مستقرة
// للرصيد اليومي والتحدي والصدارة حتى قبل أن يعمل جافاسكربت المتصفح
// (components/Chat.js يضع الكوكي نفسه من جهة العميل كاحتياطي).
// لا يلمس أي كوكي آخر (منها كوكيز next-auth)، ولا يعطّل أي مسار.
import { NextResponse } from 'next/server';

export function middleware(req) {
  const res = NextResponse.next();
  const p = req.nextUrl.pathname;
  if (p.startsWith('/_next/') || p === '/favicon.ico') return res;
  if (!req.cookies.get('void_device')) {
    const id = 'd-' + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
    res.cookies.set('void_device', id, {
      path: '/',
      maxAge: 365 * 24 * 3600,
      sameSite: 'lax'
    });
  }
  return res;
}
