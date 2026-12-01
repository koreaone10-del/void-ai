import { NextResponse } from 'next/server';
import { MODELS, PROVIDERS, CATALOG_VERSION } from '@/lib/models';

// GET /api/models — الكتالوج العام (بلا أي مفاتيح). الواجهة تقرأ منه
// النماذج المتاحة وشاراتها وحدودها.
export async function GET() {
  return NextResponse.json({
    version: CATALOG_VERSION,
    honesty: 'الطبقة المجانية بلا مفاتيح وبلا تسجيل: نماذج مفتوحة (Workers AI + Pollinations). بركة الموقع نحو 50–150 محادثة/يوم للجميع. المقايضة: أقوى مبرمج مجاني (Gemini 3.8 Flash) غير متاح بلا مفتاح.',
    providers: Object.fromEntries(
      Object.entries(PROVIDERS).map(([id, p]) => [id, { label: p.label, signup: p.signup, cardRequired: p.cardRequired, notes: p.notes }])
    ),
    models: MODELS.map((m) => ({
      id: m.id, provider: m.provider, tier: m.tier, vision: m.vision, videoNative: m.videoNative,
      context: m.context, coding: m.coding, label: m.label, badge: m.badge,
      limits: m.limits, evidence: m.evidence
    }))
  });
}
