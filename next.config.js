/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // VOID v1: لا صور خارجية عن بُعد تُحمَّل من النطاقات غير الموثوقة.
  images: { remotePatterns: [] },
  // رفع الملفات الكبيرة لا يمرّ عبر الخادم أبداً (يذهب مباشرة إلى R2
  // برابط موقّع) — لذلك لا حاجة لرفع حدّ حجم الجسم هنا.
  experimental: { serverActions: { bodySizeLimit: '2mb' } }
};
module.exports = nextConfig;
