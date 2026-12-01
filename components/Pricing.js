'use client';
import { useState } from 'react';
import { PLAN_FEATURES } from '@/lib/payments';

// ⚠️ العنوان العام للمحفظة — يُستورد من lib/payments.js (علني بطبيعته).
import { USDT_WALLET } from '@/lib/payments';

export default function Pricing() {
  const [showPay, setShowPay] = useState(false);
  const [txid, setTxid] = useState('');
  const [email, setEmail] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);

  const copyWallet = async () => {
    try { await navigator.clipboard.writeText(USDT_WALLET); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {}
  };

  const verify = async () => {
    setVerifying(true); setResult(null);
    try {
      const res = await fetch('/api/verify-payment', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ txid: txid.trim(), planId: 'pro', email: email.trim(), purpose: 'purchase' })
      });
      const data = await res.json();
      setResult(data);
    } catch (e) { setResult({ verified: false, reason: String(e.message || e) }); }
    finally { setVerifying(false); }
  };

  return (
    <div className="section">
      <div className="plans">
        <div className="void-panel plan-card">
          <h3>🆓 مجاني</h3>
          <div className="plan-price">0 <small>USDT / للأبد</small></div>
          <ul>{PLAN_FEATURES.free.map((f) => <li key={f}>{f}</li>)}</ul>
          <p>نماذج مفتوحة بلا مفاتيح وبلا تسجيل — قوية، لكنها ليست بلا قيود تماماً، وبركة Cloudflare المجانية (10,000 Neuron/يوم) مشتركة بين جميع المستخدمين: نحو 50–150 محادثة/يوم للموقع كله.</p>
        </div>
        <div className="void-panel plan-card pro">
          <h3>👑 Pro — حدود أعلى وأولوية</h3>
          <div className="plan-price">4.99 <small>USDT / شهر</small></div>
          <ul>{PLAN_FEATURES.pro.map((f) => <li key={f}>{f}</li>)}</ul>
          <button className="void-btn primary" onClick={() => setShowPay(true)}>اشترك بـ USDT (TRC20)</button>
          <p>الدفع بعملة USDT على شبكة TRON فقط. يُتحقق من الدفعة على السلسلة مباشرة — والمعاملة الواحدة لا تُستعمل مرتين أبداً.</p>
        </div>
      </div>

      {showPay && (
        <div className="modal-back" onClick={() => setShowPay(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>الدفع بـ USDT (TRC20) — Pro لشهر واحد</h3>
            <p>1) أرسل <b>4.99 USDT بالضبط</b> إلى محفظة الموقع على شبكة TRON (TRC20):</p>
            <div className="wallet-box">{USDT_WALLET}</div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button className="void-btn" onClick={copyWallet}>{copied ? '✓ نُسخ العنوان' : 'نسخ العنوان'}</button>
            </div>
            <p>2) بعد الإرسال، انسخ TXID (معرّف المعاملة، 64 حرفاً) من محفظتك والصقه هنا مع بريدك:</p>
            <input placeholder="TXID — 64 حرفاً ست عشرياً" value={txid} onChange={(e) => setTxid(e.target.value)} />
            <div style={{ height: 8 }} />
            <input placeholder="بريدك (لربط الاشتراك بحسابك)" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" style={{ direction: 'ltr', textAlign: 'left' }} />
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button className="void-btn primary" onClick={verify} disabled={verifying || !txid.trim()}>{verifying ? '… يُتحقق من السلسلة' : 'تحقق وفعّل Pro'}</button>
              <button className="void-btn" onClick={() => setShowPay(false)}>إلغاء</button>
            </div>
            {result && (
              <p style={{ color: result.verified ? 'var(--void-good)' : 'var(--void-danger)' }}>
                {result.verified ? '✓ تم التحقق! Pro مفعّل لمدة 30 يوماً.' : '✗ ' + (result.reason || 'فشل التحقق.')}
              </p>
            )}
            <p style={{ fontSize: 12 }}>لا ترسل إلا من شبكة TRC20 وبالمبلغ بالضبط — أي مبلغ مختلف يُرفض. المعاملة تُفحص على السلسلة (TronGrid) ولا تُقبل المعاملة المستعملة من قبل.</p>
          </div>
        </div>
      )}
    </div>
  );
}
