// lib/payments.js — الدفع بـ USDT على شبكة TRON (TRC20) — نمط CHIBANI AI.
// ⚠️ العنوان أدناه علني بطبيعته (يُظهره الموقع للزبائن للدفع) وليس سراً.
// لا يوجد أي مفتاح خاص هنا أبداً.
// ⚠️ غيّر العنوان إلى محفظتك قبل الإطلاق إن لم تكن هذه محفظتك.

export const USDT_WALLET = 'TTrYhS7Y8t1bqJEPST2DaGrAH3oKUni6YN';
export const USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
export const USDT_DECIMALS = 6;

// خطة واحدة مدفوعة في v1 (البساطة أولاً — أضف Business لاحقاً إن أردت).
export const PLAN_USDT = {
  free: { price: 0, label: '0 USDT', days: 0 },
  pro: { price: 4.99, label: '4.99 USDT', days: 30 }
};

export const PLAN_FEATURES = {
  free: [
    '15 رسالة / يوم (رصيد خادم حقيقي)',
    'نماذج مفتوحة بلا مفاتيح: GLM 4.7 Flash وGPT-OSS 120B وQwen Coder 32B وGemma 4',
    '4 صور / يوم للتحليل (Gemma 4)',
    'تحدّي البرمجة اليومي ولوحة الصدارة'
  ],
  pro: [
    '200 رسالة / يوم',
    'أولوية في بركة الموقع (آخر 40 طلباً/يوم محجوزة لـ Pro)',
    'بلا إعلانات',
    'دعم تطوير VOID'
  ]
};

export function priceToSun(price) {
  return Math.round(Number(price) * 1e6);
}
