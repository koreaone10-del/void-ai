import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { MODELS, PROVIDERS, AUTO_ORDER, getModel } from '@/lib/models';
import { getCloudflareAI, NO_BINDING_ERROR } from '@/lib/cf';
import { db } from '@/lib/db';
import {
  checkAndIncrement, checkPool, identityFromReq, poolExhaustedMessage,
  FREE_DAILY_MESSAGES, PRO_DAILY_MESSAGES, FREE_DAILY_IMAGES
} from '@/lib/caps';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// POST /api/chat — KEYLESS-ONLY (من 2026-12-01).
// المسار الوحيد للنماذج: ربط Cloudflare Workers AI (env.AI) — بلا مفتاح،
// يعمل فقط عند النشر على Cloudflare Pages. محلياً أو على Vercel لا يوجد
// ربط → رسالة صادقة (لا نجاح وهمي).
// Pollinations لا يُستدعى من الخادم أبداً (حدّ كل IP) — هو احتياطي من
// جهة العميل فقط (انظر components/Chat.js).
// بركة الموقع: 10,000 Neuron/يوم مجاناً ≈ 50–150 محادثة/يوم للجميع —
// الرصيد الفردي (15/يوم) صغير عمداً، والبركة هي الحدّ الحقيقي.
// الفيديو: لا فيديو أصلي في وضع بلا مفاتيح (Gemini Files API يحتاج مفتاحاً)
// — الفيديو يُحلَّل بإطارات مستخرجة في المتصفح تُرسَل كصور إلى Gemma 4
// (النموذج الوحيد هنا الذي يقبل الصور).

const MAX_HISTORY_MESSAGES = 20;
const MAX_PROMPT_CHARS = 16000;

function estimateTokens(text) {
  return Math.ceil(String(text || '').length / 4);
}

function langRule(lang) {
  const name = { ar: 'Arabic', en: 'English', fr: 'French' }[lang] || 'Arabic';
  return 'Always answer in ' + name + ' unless the user explicitly asks for another language.';
}

// البرومبت النظامي — صادق عمداً: لا يوجد "غير مقيّد" في وضع بلا مفاتيح.
// Pro تعني حدوداً أعلى وأولوية في البركة، لا نماذج مختلفة.
function buildSystem({ lang, deepThinking }) {
  return 'You are VOID — a helpful AI assistant running on open-weight models with a permissive prompt. '
    + 'Answer directly and completely where you can. You are NOT fully uncensored: you may still refuse some content. '
    + 'Never claim to be uncensored.\n' + langRule(lang) + (deepThinking ? '\nThink step by step before answering.' : '');
}

// الرسائل كما تأتي من العميل: content نص أو مصفوفة أجزاء
// [{type:'text',text},{type:'image_url',image_url:{url:'data:...'}}]
function normalizeMessages(messages) {
  return (messages || []).slice(-MAX_HISTORY_MESSAGES).map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: m.content
  }));
}
function textOf(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.filter((p) => p.type === 'text').map((p) => p.text || '').join('\n');
  return '';
}
function imagesOf(content) {
  if (!Array.isArray(content)) return [];
  return content.filter((p) => p.type === 'image_url' && p.image_url?.url).map((p) => p.image_url.url);
}

// رسائل بصيغة Workers AI: نص خالص كسلسلة، ومع صور كمصفوفة أجزاء
// (image_url مع data URL بصيغة base64 — تقبلها نماذج الرؤية).
function cfMessages(messages, system) {
  const out = [{ role: 'system', content: system }];
  for (const m of messages) {
    const parts = [];
    const t = textOf(m.content);
    if (t) parts.push({ type: 'text', text: t });
    for (const img of imagesOf(m.content)) {
      parts.push({ type: 'image_url', image_url: { url: img } });
    }
    if (!parts.length) continue;
    out.push({
      role: m.role,
      content: parts.length === 1 && parts[0].type === 'text' ? parts[0].text : parts
    });
  }
  return out;
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label || 'انتهت المهلة.')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// ---------- بث SSE الموحد ----------
function sseResponse(producer) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (obj) => {
        try { controller.enqueue(encoder.encode('data: ' + JSON.stringify(obj) + '\n\n')); } catch {}
      };
      try { await producer(emit); }
      catch (e) { emit({ type: 'error', error: String(e?.message || e) }); }
      finally { try { controller.close(); } catch {} }
    }
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' }
  });
}

// بث Workers AI: أسطر SSE بصيغة data: {"response": "..."} وتنتهي بـ data: [DONE]
async function pipeWorkersAIStream(stream, emit, meta) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let full = '';
  const handle = (line) => {
    const t = line.trim();
    if (!t.startsWith('data:')) return;
    const payload = t.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const data = JSON.parse(payload);
      const part = typeof data.response === 'string' ? data.response : '';
      if (part) { full += part; emit({ type: 'content', delta: part }); }
    } catch {}
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      handle(buf.slice(0, idx));
      buf = buf.slice(idx + 1);
    }
  }
  buf += decoder.decode();
  for (const line of buf.split('\n')) handle(line);
  emit({ type: 'done', usage: { total_tokens: estimateTokens(full) }, modelUsed: meta.model, providerUsed: meta.provider, fallbackFrom: meta.fallbackFrom || null });
}

async function emitChunked(text, emit, meta) {
  for (const c of (String(text).match(/[\s\S]{1,60}/g) || [])) emit({ type: 'content', delta: c });
  emit({ type: 'done', usage: { total_tokens: estimateTokens(text) }, modelUsed: meta.model, providerUsed: meta.provider, fallbackFrom: meta.fallbackFrom || null });
}

// ---------- بناء سلسلة المحاولات ----------
function buildChain({ modelId, images }) {
  const chain = []; // [modelId]
  const push = (mid) => { if (!chain.includes(mid)) chain.push(mid); };
  if (modelId && modelId !== 'auto') {
    const m = getModel(modelId);
    if (!m) return { error: 'النموذج غير موجود في الكتالوج.' };
    if (m.provider === 'pollinations') {
      return { error: 'Pollinations يُستدعى من متصفحك مباشرة — اختر نموذج Cloudflare أو «تلقائي».' };
    }
    push(m.id);
  }
  // ثم الترتيب التلقائي
  for (const mid of AUTO_ORDER) push(mid);
  // الصور: Gemma 4 فقط يقبلها في الكتالوج بلا مفاتيح
  const filtered = images ? chain.filter((mid) => getModel(mid)?.vision) : chain;
  if (images && filtered.length === 0) {
    return { error: 'لا يوجد نموذج رؤية متاح الآن — أعد المحاولة لاحقاً.' };
  }
  return { chain: filtered };
}

export async function POST(req) {
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'طلب غير صالح (JSON).' }, { status: 400 }); }
  const { messages = [], modelId = 'auto', lang = 'ar', deepThinking = false, stream = true } = body;
  if (!Array.isArray(messages) || messages.length === 0) {
    return NextResponse.json({ error: 'لا توجد رسائل للإرسال.' }, { status: 400 });
  }
  const promptChars = messages.map((m) => textOf(m.content).length).reduce((a, b) => a + b, 0);
  if (promptChars > MAX_PROMPT_CHARS) {
    return NextResponse.json({ error: 'الرسالة أطول من الحد المسموح (16,000 حرف).' }, { status: 400 });
  }
  const imageCount = messages.flatMap((m) => imagesOf(m.content)).length;
  if (imageCount > 4) {
    return NextResponse.json({ error: '4 صور كحد أقصى لكل رسالة — صغّر الصور أو أرسلها على دفعات.' }, { status: 400 });
  }

  // الهوية والخطة
  let session = null;
  try { session = await getServerSession(authOptions); } catch {}
  const userKey = identityFromReq(req, session);
  let plan = 'free';
  try {
    const sub = await db.getSubscription(userKey);
    if (sub && sub.plan === 'pro' && sub.expiresAt > Date.now()) plan = 'pro';
  } catch {}

  // ربط Workers AI أولاً (فشل سريع برسالة صادقة قبل استهلاك أي رصيد)
  const ai = getCloudflareAI();
  if (!ai) {
    return NextResponse.json({
      error: NO_BINDING_ERROR,
      attempts: [{ provider: 'cloudflare', error: 'لا يوجد ربط Workers AI في هذه البيئة.' }],
      clientFallback: 'pollinations'
    }, { status: 502 });
  }

  // الرصيد اليومي الفردي — على الخادم، قبل أي استدعاء نموذج
  const msgLimit = plan === 'pro' ? PRO_DAILY_MESSAGES : FREE_DAILY_MESSAGES;
  const cap = checkAndIncrement(userKey, 'messages', msgLimit);
  if (!cap.allowed) {
    return NextResponse.json({ error: poolExhaustedMessage(), remaining: 0, resetAt: cap.resetAt }, { status: 429 });
  }
  if (imageCount > 0 && plan === 'free') {
    const imgCap = checkAndIncrement(userKey, 'images', FREE_DAILY_IMAGES);
    if (!imgCap.allowed) {
      return NextResponse.json({ error: 'انتهت حصة تحليل الصور المجانية اليوم (4 صور) — عُد غداً أو ارتقِ إلى Pro.', remaining: 0 }, { status: 429 });
    }
  }

  // بركة الموقع الكلية (10,000 Neuron/يوم) — الحدّ الحقيقي
  const pool = checkPool(plan);
  if (!pool.allowed) {
    return NextResponse.json({
      error: poolExhaustedMessage(),
      remaining: 0,
      clientFallback: 'pollinations',
      hint: 'بركة Workers AI اليومية ممتلئة — جرّب Pollinations من متصفحك (100 رد/IP/يوم) أو عُد غداً.'
    }, { status: 429 });
  }

  const { chain, error } = buildChain({ modelId, images: imageCount > 0 });
  if (error) return NextResponse.json({ error }, { status: 402 });

  const normalized = normalizeMessages(messages);
  const system = buildSystem({ lang, deepThinking });
  const attempts = [];
  const requested = modelId && modelId !== 'auto' ? { model: modelId } : null;
  const maxTokens = deepThinking ? 4096 : 2048;

  for (const mid of chain) {
    const model = getModel(mid);
    if (!model) continue;
    const fellBack = requested && mid !== requested.model;
    const meta = { provider: 'cloudflare', model: mid, fallbackFrom: fellBack ? requested : null };
    try {
      const input = {
        messages: cfMessages(normalized, system),
        temperature: 0.7,
        max_tokens: maxTokens
      };
      if (stream) {
        const s = await withTimeout(
          ai.run(mid, { ...input, stream: true }),
          60000,
          'انتهت مهلة بدء البث من Workers AI.'
        );
        return sseResponse((emit) => pipeWorkersAIStream(s, emit, meta));
      }
      const res = await withTimeout(ai.run(mid, input), 90000, 'انتهت مهلة Workers AI.');
      const content = typeof res?.response === 'string' ? res.response : '';
      return NextResponse.json({ content, usage: res?.usage || null, modelUsed: mid, providerUsed: 'cloudflare', fallbackFrom: meta.fallbackFrom });
    } catch (e) {
      attempts.push({ provider: 'cloudflare', model: mid, error: String(e?.message || e).slice(0, 200) });
      continue; // جرّب النموذج التالي في السلسلة
    }
  }

  const firstErr = attempts.find((a) => a.error);
  return NextResponse.json({
    error: 'تعذّر الحصول على رد من أي نموذج.' + (firstErr ? ' آخر سبب: ' + String(firstErr.error).slice(0, 160) : ''),
    attempts: attempts.slice(0, 12),
    clientFallback: 'pollinations',
    hint: 'إن استمر الفشل، جرّب Pollinations من المتصفح (بدون مفتاح) أو أعد المحاولة بعد قليل.'
  }, { status: 502 });
}
