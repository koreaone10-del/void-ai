import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { identityFromReq } from '@/lib/caps';

// POST /api/upload-url — رابط PUT موقّع للرفع المباشر إلى R2.
// الخادم يوقّع فقط؛ بايتات الملف لا تمرّ عبره أبداً (Vercel 4.5MB و
// Workers 10ms CPU يمنعان الوكالة). المتصفح يرفع مباشرة إلى R2.
// يتطلب: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET.
// حدّ v1: 100MB للملف الواحد، وملفات tmp/ تُحذف بعد 48 ساعة بقاعدة
// دورة حياة على الدلو (انظر README).

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FILE_BYTES = 100 * 1024 * 1024;
const ALLOWED_TYPES = [
  'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
  'video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo', 'video/x-matroska',
  'text/plain', 'application/pdf', 'application/zip'
];

function s3() {
  return new S3Client({
    region: 'auto',
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || ''
    }
  });
}

export async function POST(req) {
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'طلب غير صالح.' }, { status: 400 }); }
  const { filename, contentType, size } = body || {};
  if (!filename || !contentType) return NextResponse.json({ error: 'اسم الملف ونوعه مطلوبان.' }, { status: 400 });
  if (!ALLOWED_TYPES.includes(contentType)) return NextResponse.json({ error: 'نوع الملف غير مسموح.' }, { status: 400 });
  if (!Number.isInteger(size) || size <= 0 || size > MAX_FILE_BYTES) {
    return NextResponse.json({ error: 'حجم الملف غير صالح (الحد 100MB).' }, { status: 400 });
  }
  if (!process.env.R2_ACCOUNT_ID || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY || !process.env.R2_BUCKET) {
    return NextResponse.json({ error: 'تخزين R2 غير مضبوط على الخادم — الرفع المباشر غير متاح بعد.' }, { status: 503 });
  }
  let session = null;
  try { session = await getServerSession(authOptions); } catch {}
  const userKey = identityFromReq(req, session).replace(/[^a-zA-Z0-9:_-]/g, '');
  const safeName = String(filename).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const key = `uploads/${userKey}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;
  try {
    const url = await getSignedUrl(
      s3(),
      new PutObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key, ContentType: contentType }),
      { expiresIn: 300 }
    );
    return NextResponse.json({ url, key, expiresIn: 300 });
  } catch (e) {
    return NextResponse.json({ error: 'تعذّر توقيع رابط الرفع: ' + String(e.message || e).slice(0, 120) }, { status: 502 });
  }
}
