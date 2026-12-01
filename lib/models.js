// lib/models.js — الكتالوج الوحيد المعتمد لنماذج VOID — بلا مفاتيح.
// القاعدة الذهبية: أسماء النماذج والحدود هنا "إعدادات" تُعاد مراجعتها
// أسبوعياً — لا تُثبَّت في أي مكان آخر. القوائم الحرة تدور شهرياً:
// Cloudflare ألغت 24 نموذجاً في 20 تشرين الثاني 2026. عند انتهاء نموذج،
// احذف سطره هنا فقط وسيتراجع الراوتر تلقائياً للنموذج التالي.
// آخر تحقق من كل الحقائق: 2026-12-01 (انظر research_notes).
//
// KEYLESS-ONLY (من 2026-12-01): لا يوجد أي مفتاح API لأي نموذج في هذا
// المشروع — المستخدم رفض النماذج ذات المفاتيح المتغيرة. المساران الوحيدان:
//   (1) Cloudflare Workers AI عبر الربط env.AI — يعمل فقط عند النشر على
//       Cloudflare Pages، بلا مفتاح وبلا تسجيل، 10,000 Neuron/يوم مجاناً.
//   (2) Pollinations Classic من متصفح المستخدم فقط (حدّ كل IP).
// المقايضة الصادقة: أقوى مبرمج مجاني (Gemini 3.8 Flash، 73.7% DeepSWE)
// غير متاح بلا مفتاح — هذه النماذج الأربعة هي أفضل ما يمكن تشغيله بلا
// مفاتيح. لا تعِد المستخدمين بـ Gemini.

export const CATALOG_VERSION = '2026-12-01-keyless';
export const CATALOG_RECHECK = 'أعد فحص هذه القائمة أسبوعياً من لوحة Cloudflare قبل أي إطلاق.';

// كل مزود: لا متغير بيئة لمفاتيح في وضع بلا مفاتيح (keyEnv = null).
export const PROVIDERS = {
  cloudflare: {
    label: 'Cloudflare Workers AI',
    kind: 'workers-ai', // ربط env.AI — بلا مفتاح، يعمل فقط على Cloudflare
    baseURL: null,
    keyEnv: null,
    needsKey: false,
    signup: null,
    cardRequired: false,
    notes: '10,000 Neuron/يوم مجاناً (بركة الموقع الكلية ~50–150 محادثة/يوم). 24 نموذجاً أُلغيت في 20 تشرين الثاني 2026 — لا تستعمل Kimi K2.6/2.7 أو GLM-5.2/5.3 أو DeepSeek V4 أو Nemotron 3 هنا.'
  },
  pollinations: {
    label: 'Pollinations Classic',
    kind: 'pollinations', // keyless — يُستدعى من متصفح المستخدم فقط، لا من الخادم
    baseURL: 'https://text.pollinations.ai',
    keyEnv: null,
    needsKey: false,
    signup: null,
    cardRequired: false,
    notes: 'نموذج نصي واحد فقط (openai-fast = GPT-OSS 20B). 100 رد/IP/يوم، طلب كل 45 ثانية، رد ≤1,500 توكن. حدّ كل IP يعني أن الخادم المشترك يحرق الحصة للجميع — لذلك هو احتياطي من جهة العميل فقط.'
  }
};

// النماذج مرتبة حسب الأولوية. tier: 'free' دائماً في وضع بلا مفاتيح
// (Pro تعني حدوداً أعلى وأولوية في البركة، لا نماذج مختلفة).
// vision: يقبل صوراً. videoNative: لا يوجد في وضع بلا مفاتيح
// (الفيديو الأصلي يحتاج Gemini Files API بمفتاح — الفيديو هنا إطارات فقط).
// limits: نص الحدود كما تحققنا منها في 2026-12-01.
export const MODELS = [
  // ——— Workers AI عبر الربط (الخادم) ———
  {
    id: '@cf/zai-org/glm-4.7-flash', provider: 'cloudflare', tier: 'free', vision: false, videoNative: false,
    context: 131072, coding: 4,
    label: 'GLM 4.7 Flash', badge: 'الأقوى في VOID',
    limits: 'من بركة 10,000 Neuron/يوم المشتركة (~36k Neuron/مليون توكن خرج)',
    evidence: 'عائلة GLM-4.6: 68.2% SWE-bench Verified'
  },
  {
    id: '@cf/openai/gpt-oss-120b', provider: 'cloudflare', tier: 'free', vision: false, videoNative: false,
    context: 128000, coding: 4,
    label: 'GPT-OSS 120B', badge: 'استدلال قوي',
    limits: 'من بركة 10,000 Neuron/يوم المشتركة (~68k Neuron/مليون توكن خرج)',
    evidence: 'استدلال عام قوي مفتوح الوزن'
  },
  {
    id: '@cf/qwen/qwen2.5-coder-32b-instruct', provider: 'cloudflare', tier: 'free', vision: false, videoNative: false,
    context: 32768, coding: 3,
    label: 'Qwen 2.5 Coder 32B', badge: 'مبرمج متخصص',
    limits: 'من بركة 10,000 Neuron/يوم المشتركة',
    evidence: 'مبرمج مخصص؛ Qwen3-Coder 480B (69.6%) ليس متاحاً بلا مفتاح في أي مكان'
  },
  {
    id: '@cf/google/gemma-4-26b-a4b-it', provider: 'cloudflare', tier: 'free', vision: true, videoNative: false,
    context: 262144, coding: 3,
    label: 'Gemma 4 26B', badge: 'رؤية + برمجة',
    limits: 'من بركة 10,000 Neuron/يوم المشتركة؛ النموذج الوحيد هنا الذي يقبل الصور',
    evidence: 'نموذج Google مفتوح؛ رؤية جيدة'
  },
  // ——— احتياطي من جهة العميل فقط ———
  {
    id: 'openai-fast', provider: 'pollinations', tier: 'free', vision: false, videoNative: false,
    context: 16000, coding: 2,
    label: 'Pollinations Classic', badge: 'بدون مفتاح — من المتصفح',
    limits: '100 رد/IP/يوم، طلب كل 45 ثانية، رد ≤1,500 توكن — من المتصفح فقط',
    evidence: 'GPT-OSS 20B؛ احتياطي من جهة العميل'
  }
];

// المسارات التي تحتاج مفاتيح — أُزيلت في إعادة البناء بلا مفاتيح (2026-12-01):
// Gemini (gemini-3.8-flash) وGroq وSambaNova وNVIDIA NIM وOpenRouter :free
// كلها تحتاج مفتاح API يتغير — المستخدم رفضها.
// النماذج الميتة — لا تستعملها أبداً (محفوظة هنا حتى لا يعيد أحد إضافتها):
// Together AI (لا تجربة مجانية، أول شراء ≥15$)؛ Hugging Face Inference
// (رصيد مجاني 0$ منذ خريف 2026)؛ Cerebras (تجربة 5$ ببطاقة)؛ Fireworks
// (رصيد 1$ لمرة واحدة)؛ Cohere trial (ممنوع للإنتاج)؛ Kimi K2.6/2.7 و
// GLM-5.2/5.3 وDeepSeek V4 وNemotron 3 على Cloudflare (أُلغيت 20/11/2026).
export const DEAD_PROVIDERS = ['together', 'huggingface', 'cerebras', 'fireworks', 'cohere-trial'];

export function getModel(modelId) {
  return MODELS.find((m) => m.id === modelId) || null;
}
export function freeModels() { return MODELS.filter((m) => m.tier === 'free'); }
export function proModels() { return MODELS.filter((m) => m.tier === 'pro'); }
export function visionModels() { return MODELS.filter((m) => m.vision); }

// الترتيب التلقائي للراوتر: الأقوى أولاً، ثم الاحتياطيات.
// "auto" تعني: جرّب بهذا الترتيب حتى ينجح أحدها.
export const AUTO_ORDER = [
  '@cf/zai-org/glm-4.7-flash',
  '@cf/openai/gpt-oss-120b',
  '@cf/qwen/qwen2.5-coder-32b-instruct',
  '@cf/google/gemma-4-26b-a4b-it'
];
