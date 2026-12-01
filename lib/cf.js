// lib/cf.js — الوصول إلى ربط Cloudflare (Workers AI) عند النشر على Pages.
// محلياً (next dev / next start) أو على Vercel: لا يوجد ربط → null،
// والمسارات تعيد رسالة صادقة بدلاً من نجاح وهمي.
// الربط يُصرَّح عنه في wrangler.toml:
//   [ai]
//   binding = "AI"
// ويُبنى المشروع بمحوّل Cloudflare الرسمي:
//   npx @cloudflare/next-on-pages
//   npx wrangler pages deploy
import { getRequestContext } from '@cloudflare/next-on-pages';

// يعيد كائن ربط Workers AI (env.AI) أو null إن لم يكن متاحاً.
// لا يرمي أبداً — الفشل هنا يعني "ليست بيئة Cloudflare"، لا عطلاً.
export function getCloudflareAI() {
  try {
    const { env } = getRequestContext();
    return env?.AI || null;
  } catch {
    return null;
  }
}

// رسالة الخطأ الصادقة الموحدة عند غياب الربط (تطوير محلي / Vercel).
export const NO_BINDING_ERROR =
  'ربط Workers AI غير متاح في هذه البيئة — نماذج VOID بلا مفاتيح تعمل فقط عند النشر على Cloudflare Pages. يمكنك الآن استعمال Pollinations من متصفحك (بدون مفتاح) أو النشر على Cloudflare.';
