'use client';
import { useEffect, useState } from 'react';

// تحدّي البرمجة اليومي: الاختبارات الظاهرة تعمل في متصفحك أنت (كودك لا
// يغادر جهازك في هذه الخطوة)؛ الإرسال النهائي يصححه حكم على الخادم
// (حكم Workers AI — GLM 4.7 Flash، بلا مفتاح) ضد اختبارات مخفية. الكود لا يُنفَّذ على الخادم أبداً.
// oauthOn: هل Google OAuth مفعّل؟ (من app/page.js عبر /api/auth/providers)
//   - مفعّل → الإرسال يتطلب تسجيل الدخول (منع الزراعة).
//   - معطّل (وضع الضيف) → الضيف يرسل بهوية جهازه (كوكي void_device).
//   - null (لم يُعرف بعد) → السلوك الآمن: يتطلب تسجيل الدخول حتى يُعرف.
export default function Challenge({ oauthOn }) {
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState('');
  const [localResult, setLocalResult] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    fetch('/api/challenge').then((r) => r.json()).then((d) => {
      setChallenge(d.challenge);
      setCode(d.challenge?.signature ? d.challenge.signature + '\n  // اكتب حلك هنا\n' : '');
    }).catch(() => {});
    fetch('/api/auth/session').then((r) => r.json()).then((s) => setSignedIn(!!s?.user)).catch(() => {});
  }, []);

  const runLocal = () => {
    setLocalResult('');
    if (!challenge) return;
    try {
      // يعمل في متصفح المستخدم فقط — كوده في جهازه.
      const fn = new Function(code + '\nreturn { ' + extractNames() + ' };');
      const fns = fn();
      const lines = [];
      for (const t of challenge.visibleTests) {
        const args = JSON.parse('[' + t.input + ']');
        const name = firstFunctionName();
        const got = fns[name] ? fns[name](...args) : '؟ (الدالة غير معرّفة)';
        const want = JSON.parse(t.expected);
        const ok = JSON.stringify(got) === JSON.stringify(want);
        lines.push((ok ? '✓' : '✗') + ' (' + t.input + ') → ' + JSON.stringify(got) + (ok ? '' : ' (المتوقع ' + t.expected + ')'));
      }
      setLocalResult(lines.join('\n'));
    } catch (e) {
      setLocalResult('خطأ في الكود: ' + String(e.message || e));
    }
  };

  const extractNames = () => {
    const m = String(code).match(/function\s+([A-Za-z_$][\w$]*)/g) || [];
    const names = m.map((s) => s.replace('function ', '').trim());
    if (/class\s+LRUCache/.test(code)) return 'LRUCache';
    return names.join(', ');
  };
  const firstFunctionName = () => {
    const m = String(code).match(/function\s+([A-Za-z_$][\w$]*)/);
    return m ? m[1] : null;
  };

  const submit = async () => {
    setError(''); setResult(null); setBusy(true);
    try {
      const res = await fetch('/api/challenge', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, challengeId: challenge.id })
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'خطأ ' + res.status); return; }
      setResult(data);
    } catch (e) { setError(String(e.message || e)); }
    finally { setBusy(false); }
  };

  if (!challenge) return <div className="section void-panel"><p>… يتحمل تحدي اليوم</p></div>;

  return (
    <div className="section void-panel">
      <h2>🏆 تحدي اليوم — {challenge.title} <span style={{ color: 'var(--void-muted)', fontSize: 13 }}>({challenge.difficulty}) · {challenge.date}</span></h2>
      <p>{challenge.prompt}</p>
      <div className="challenge-tests">{challenge.visibleTests.map((t) => 'الدخل: ' + t.input + '\nالمتوقع: ' + t.expected).join('\n---\n')}</div>
      <textarea className="challenge-editor" value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="void-btn" onClick={runLocal}>▶ جرّب الاختبارات الظاهرة (في متصفحك)</button>
        <button className="void-btn primary" onClick={submit} disabled={busy || (oauthOn !== false && !signedIn)}>{busy ? '… يُحكَّم' : 'أرسل الحل للتحكيم'}</button>
        {oauthOn === false && <span style={{ color: 'var(--void-muted)', fontSize: 13, alignSelf: 'center' }}>وضع الضيف: تشارك بهوية جهازك — مسح الكوكيز ينشئ هوية جديدة ولا تنتقل نقاطك.</span>}
        {oauthOn !== false && !signedIn && <span style={{ color: 'var(--void-warn)', fontSize: 13, alignSelf: 'center' }}>سجّل الدخول بـ Google من الأعلى للمشاركة في الصدارة.</span>}
      </div>
      {localResult && <div className="challenge-tests">{localResult}</div>}
      {error && <p style={{ color: 'var(--void-danger)' }}>{error}</p>}
      {result && (
        <div className="void-panel" style={{ padding: 12 }}>
          {result.passed ? (
            <p style={{ color: 'var(--void-good)' }}>🎉 نجحت! +{result.points} نقطة (أساسية 100 + سرعة {result.breakdown?.speed || 0} + سلسلة {result.breakdown?.streak || 0}) — مجموعك اليوم: {result.total}. الحكم: {result.judge}</p>
          ) : (
            <p style={{ color: 'var(--void-warn)' }}>لم ينجح بعد: {result.reason} ({result.passedTests}/{result.totalTests} اختبارات مخفية) — بقيت {result.remainingAttempts} محاولات اليوم.</p>
          )}
        </div>
      )}
      <p>النقاط: 100 أساسية + حتى 50 مكافأة سرعة (تتلاشى خلال اليوم) + سلسلة. أول نجاح لكل مستخدم لكل تحدٍّ هو الذي يُحتسب. الكود لا يُنفَّذ على الخادم أبداً — التحكيم عبر نموذج يقرأ كودك ويحكم.</p>
    </div>
  );
}
