import { NextResponse } from 'next/server';
import { USDT_WALLET, USDT_CONTRACT, PLAN_USDT, priceToSun } from '@/lib/payments';
import { db } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// POST /api/verify-payment — تحقق حقيقي من دفعة USDT (TRC20) عبر TronGrid.
// نمط CHIBANI AI + الإصلاح المطلوب: سجل TXID المستعملة في قاعدة البيانات
// المشتركة (lib/db.js) بدلاً من localStorage — يمنع إعادة استعمال المعاملة
// نفسها عبر أجهزة مختلفة (ثغرة الإنفاق المزدوج في CHIBANI).
// الجسم: { txid, planId: 'pro', email, purpose: 'purchase'|'recheck' }
// الشروط (كلها): معاملة موجودة وناجحة ومؤكدة؛ حدث Transfer لعقد USDT؛
// المستلم محفظة الموقع بالضبط؛ المبلغ = سعر الخطة بالضبط؛ TXID غير
// مستعمل من قبل؛ وفي وضع الشراء: المعاملة خلال 24 ساعة.

const TXID_RE = /^[0-9a-fA-F]{64}$/;
const TRONGRID = 'https://api.trongrid.io/v1';

async function tg(path, ms) {
  const r = await fetch(TRONGRID + path, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(ms)
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('TronGrid ردّ بالحالة ' + r.status);
  return r.json();
}

export async function POST(req) {
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ verified: false, reason: 'طلب غير صالح (JSON).' }, { status: 400 }); }
  const { txid, planId, email, purpose } = body || {};
  const plan = PLAN_USDT[planId];
  if (!plan || plan.price <= 0) return NextResponse.json({ verified: false, reason: 'الخطة غير صالحة للشراء (الخطة المجانية لا تحتاج دفعاً).' }, { status: 400 });
  if (!txid || !TXID_RE.test(String(txid).trim())) {
    return NextResponse.json({ verified: false, reason: 'TXID غير صالح — يجب أن يكون 64 حرفاً ست عشرياً (انسخه من محفظتك بعد إرسال الدفعة).' }, { status: 400 });
  }
  const id = String(txid).trim().toLowerCase();
  // الإصلاح: فحص السجل المشترك قبل أي تحقق آخر
  if (purpose === 'purchase' && (await db.isTxidUsed(id))) {
    return NextResponse.json({ verified: false, reason: 'هذه المعاملة استُعملت من قبل لشراء خطة — لا يمكن إعادة استعمال TXID نفسه.' }, { status: 409 });
  }
  const expectedSun = String(priceToSun(plan.price));
  const checks = {
    txExists: false, txSuccess: false, transferFound: false,
    recipientOk: false, amountOk: false, recentOk: purpose !== 'purchase', notSelf: false, txidUnused: true
  };
  try {
    const tx = await tg('/transactions/' + id, 10000);
    if (!tx || !tx.ret || !tx.ret.length) {
      return NextResponse.json({ verified: false, reason: 'المعاملة غير موجودة على شبكة TRON — تأكد من TXID وأنه على شبكة TRC20 (وليس ERC20 أو BEP20).', checks });
    }
    checks.txExists = true;
    const ret = tx.ret[0] || {};
    if (ret.contractRet !== 'SUCCESS') {
      return NextResponse.json({ verified: false, reason: 'المعاملة موجودة لكنها فاشلة على السلسلة (contractRet: ' + String(ret.contractRet || '؟') + ').', checks });
    }
    checks.txSuccess = true;
    if (!tx.blockNumber) {
      return NextResponse.json({ verified: false, reason: 'المعاملة ما زالت غير مؤكدة (بلا رقم بلوك) — انتظر تأكيد الشبكة دقيقة ثم أعد التحقق.', checks });
    }
    const events = await tg('/transactions/' + id + '/events', 10000);
    const transfers = (events?.data || []).filter((e) => e.event_name === 'Transfer' && e.contract_address === USDT_CONTRACT);
    if (!transfers.length) {
      return NextResponse.json({ verified: false, reason: 'المعاملة ليست تحويل USDT (TRC20) — لا يوجد حدث Transfer لعقد USDT الرسمي فيها.', checks });
    }
    checks.transferFound = true;
    const hit = transfers.find((e) => String(e.result?.to || '') === USDT_WALLET);
    if (!hit) {
      return NextResponse.json({ verified: false, reason: 'التحويل موجود لكن المستلم ليس محفظة الموقع — أرسل المبلغ إلى العنوان المعروض في نافذة الدفع بالضبط.', checks });
    }
    checks.recipientOk = true;
    const value = String(hit.result?.value ?? '');
    if (value !== expectedSun) {
      return NextResponse.json({ verified: false, reason: 'المبلغ لا يطابق سعر الخطة: أُرسل ' + (Number(value) / 1e6) + ' USDT بينما سعر الخطة ' + plan.price + ' USDT بالضبط.', checks });
    }
    checks.amountOk = true;
    const from = String(hit.result?.from || '');
    if (from && from !== USDT_WALLET) checks.notSelf = true;
    if (purpose === 'purchase') {
      const ts = Number(tx.block_timestamp || 0);
      const ageH = ts ? (Date.now() - ts) / 3600000 : Infinity;
      if (!ts || ageH > 24) {
        return NextResponse.json({ verified: false, reason: 'المعاملة أقدم من 24 ساعة — هذه النافذة للمدفوعات الجديدة فقط.', checks });
      }
      checks.recentOk = true;
      // تسجيل TXID في السجل المشترك + تفعيل الاشتراك
      const userKey = email ? 'user:' + String(email).toLowerCase() : 'tx:' + id.slice(0, 12);
      await db.markTxidUsed(id, { plan: planId, email: String(email || ''), from });
      await db.setSubscription(userKey, {
        plan: planId,
        expiresAt: Date.now() + PLAN_USDT[planId].days * 24 * 3600 * 1000,
        txid: id
      });
    }
    return NextResponse.json({
      verified: true,
      plan: planId,
      price: plan.price,
      txid: id,
      email: String(email || '').slice(0, 120) || null,
      from,
      to: USDT_WALLET,
      amountUsdt: plan.price,
      blockNumber: tx.blockNumber,
      timestamp: tx.block_timestamp,
      checks
    });
  } catch (e) {
    return NextResponse.json({ verified: false, reason: 'تعذّر الوصول إلى شبكة TRON الآن (' + String(e.message || e).slice(0, 120) + ') — أعد المحاولة بعد قليل، فأموالك في أمان على السلسلة.', checks }, { status: 502 });
  }
}
