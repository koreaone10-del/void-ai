// lib/auth.js — Google OAuth عبر next-auth v4 (نمط CHIBANI AI).
// وضع الضيف أولاً (v1): الموقع يعمل كاملاً بلا OAuth — المحادثة والتحدي
// والصدارة بهوية جهاز (كوكي void_device، يضعه middleware.js و
// components/Chat.js، ويقرأه identityFromReq في lib/caps.js).
// تسجيل الدخول بـ Google اختياري ويُفعَّل فقط عند ضبط
// GOOGLE_CLIENT_ID وGOOGLE_CLIENT_SECRET معاً. بلا OAuth:
//   - providers = [] (next-auth v4 يقبل المصفوفة الفارغة — لا يعطّل
//     البناء ولا /api/auth/session، و/api/auth/providers تعيد {})
//   - زر «دخول بـ Google» مخفي (app/page.js يقرأ /api/auth/providers)
//   - التحدي والصدارة يعملان بهوية الجهاز (مع تحذير الزراعة في README)
// عند تفعيل OAuth لاحقاً، يعود التحدي ليتطلب Google (منع الزراعة).
import GoogleProvider from 'next-auth/providers/google';

export const OAUTH_ENABLED = Boolean(
  process.env.GOOGLE_CLIENT_ID &&
  process.env.GOOGLE_CLIENT_SECRET &&
  process.env.GOOGLE_CLIENT_ID !== 'missing' &&
  process.env.GOOGLE_CLIENT_SECRET !== 'missing'
);

export const authOptions = {
  providers: OAUTH_ENABLED
    ? [
        GoogleProvider({
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET
        })
      ]
    : [],
  session: { strategy: 'jwt' },
  // احتياطي للتطوير فقط — في الإنتاج يجب ضبط NEXTAUTH_SECRET عند تفعيل
  // OAuth. بلا OAuth لا توجد جلسات أصلاً، فالاحتياطي لا يُستعمل عملياً.
  secret: process.env.NEXTAUTH_SECRET || 'void-dev-secret-change-me',
  callbacks: {
    async jwt({ token, account, profile }) {
      if (account) token.provider = account.provider;
      if (profile?.email) token.email = profile.email;
      return token;
    },
    async session({ session, token }) {
      if (token?.email) session.user.email = token.email;
      return session;
    }
  }
};
