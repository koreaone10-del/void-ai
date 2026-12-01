'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import CodeBlock from './CodeBlock';
import { resizeImageFile, extractVideoFrames, MAX_IMAGES_PER_MESSAGE } from '@/lib/media';

// محادثة VOID: بث SSE، جلسات طويلة (تُرسَل آخر 20 رسالة فقط للخادم)،
// رفع صور (تصغير قبل الإرسال) وفيديو (استخراج إطارات من المتصفح)،
// وضع مقارنة (نفس السؤال لنموذجين)، واحتياطي Pollinations من المتصفح.

function deviceId() {
  let id = null;
  try {
    const m = document.cookie.match(/(?:^|;\s*)void_device=([^;]+)/);
    id = m && m[1];
    if (!id) {
      id = 'd-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      document.cookie = 'void_device=' + id + '; path=/; max-age=' + 365 * 24 * 3600;
    }
  } catch {}
  return id || 'unknown';
}

// يحوّل نص الرسالة إلى مقاطع: نص عادي / كتل كود ```lang ... ```
function renderMessage(text) {
  const parts = String(text || '').split(/(```[\s\S]*?```)/g);
  return parts.map((p, i) => {
    const m = p.match(/^```(\w*)\n?([\s\S]*?)```$/);
    if (m) return <CodeBlock key={i} code={m[2].replace(/\n$/, '')} lang={m[1] || 'code'} />;
    if (!p) return null;
    // كود مضمّن `...` يبقى نصاً — تنسيق خفيف فقط
    return <span key={i}>{p}</span>;
  });
}

// Pollinations من المتصفح (حدّ كل IP — لا يمرّ بالخادم أبداً).
async function callPollinationsClient(prompt) {
  const r = await fetch('https://text.pollinations.ai/' + encodeURIComponent(String(prompt).slice(0, 4000)) + '?model=openai-fast');
  if (!r.ok) throw new Error('Pollinations ردّ بالحالة ' + r.status + ' — قد تكون حصتك اليومية (100/IP) انتهت أو لم يمر 45 ثانية على آخر طلب.');
  return r.text();
}

export default function Chat() {
  const [models, setModels] = useState([]);
  const [modelId, setModelId] = useState('auto');
  const [compare, setCompare] = useState(false);
  const [compareModelId, setCompareModelId] = useState('DeepSeek-V3.2');
  const [sessions, setSessions] = useState([]);
  const [currentId, setCurrentId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [deepThinking, setDeepThinking] = useState(false);
  const [attachments, setAttachments] = useState([]); // [{dataUrl, name, kind:'image'|'frame', atSeconds}]
  const [error, setError] = useState('');
  const [usage, setUsage] = useState(null); // {remaining}
  const scrollRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => { deviceId(); }, []);

  useEffect(() => {
    fetch('/api/models').then((r) => r.json()).then((d) => setModels(d.models || [])).catch(() => {});
    try {
      const saved = JSON.parse(localStorage.getItem('void_sessions') || '[]');
      setSessions(saved);
      const last = saved[0];
      if (last) { setCurrentId(last.id); setMessages(last.messages || []); }
    } catch {}
  }, []);

  useEffect(() => {
    try { localStorage.setItem('void_sessions', JSON.stringify(sessions.slice(0, 20))); } catch {}
  }, [sessions]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  const saveSession = useCallback((id, msgs) => {
    setSessions((prev) => {
      const title = (msgs.find((m) => m.role === 'user')?.content || 'محادثة جديدة');
      const textTitle = typeof title === 'string' ? title : 'محادثة مع صور';
      const row = { id, title: textTitle.slice(0, 60), messages: msgs, updatedAt: Date.now() };
      const rest = prev.filter((s) => s.id !== id);
      return [row, ...rest].slice(0, 20);
    });
  }, []);

  const newChat = () => {
    const id = 'c-' + Date.now().toString(36);
    setCurrentId(id); setMessages([]); setError(''); setAttachments([]);
  };

  const onPickImages = async (files) => {
    const list = [...files].slice(0, MAX_IMAGES_PER_MESSAGE - attachments.length);
    for (const f of list) {
      try {
        const img = await resizeImageFile(f);
        setAttachments((prev) => [...prev, { dataUrl: img.dataUrl, name: f.name, kind: 'image' }]);
      } catch (e) { setError(String(e.message || e)); }
    }
  };

  const onPickVideo = async (file) => {
    setBusy(true); setError('');
    try {
      const { frames, duration } = await extractVideoFrames(file, { fps: 1, maxFrames: 8 });
      setAttachments((prev) => [
        ...prev,
        ...frames.map((fr) => ({ dataUrl: fr.dataUrl, name: file.name + ' @' + fr.atSeconds + 's', kind: 'frame', atSeconds: fr.atSeconds }))
      ]);
      setInput((prev) => (prev ? prev + '\n' : '') + '[فيديو: ' + duration + ' ثانية، ' + frames.length + ' إطارات مستخرجة — حلّل ما يحدث في كل إطار مع ذكر وقت كل لقطة]');
    } catch (e) { setError(String(e.message || e)); }
    finally { setBusy(false); }
  };

  const buildUserContent = () => {
    const text = input.trim();
    if (!attachments.length) return text;
    const parts = [{ type: 'text', text: text || 'حلّل هذه الصور/الإطارات.' }];
    for (const a of attachments) parts.push({ type: 'image_url', image_url: { url: a.dataUrl } });
    return parts;
  };

  const sendOne = async (model, history, onDelta) => {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history, modelId: model, lang: 'ar', deepThinking, stream: true }),
      signal: abortRef.current?.signal
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const err = new Error(data.error || 'خطأ ' + res.status);
      err.data = data;
      throw err;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let meta = {};
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, idx); buf = buf.slice(idx + 2);
        for (const line of chunk.split('\n')) {
          if (!line.startsWith('data:')) continue;
          let ev;
          try { ev = JSON.parse(line.slice(5).trim()); } catch { continue; }
          if (ev.type === 'content' || ev.type === 'reasoning') onDelta(ev.delta || '');
          else if (ev.type === 'done') meta = ev;
          else if (ev.type === 'error') throw new Error(ev.error || 'خطأ أثناء البث.');
        }
      }
    }
    return meta;
  };

  const send = async () => {
    const text = input.trim();
    if ((!text && !attachments.length) || busy) return;
    setError(''); setBusy(true);
    abortRef.current = new AbortController();
    const id = currentId || ('c-' + Date.now().toString(36));
    if (!currentId) setCurrentId(id);
    const userMsg = { role: 'user', content: buildUserContent(), attachments: attachments.map((a) => ({ dataUrl: a.dataUrl, name: a.name, kind: a.kind })) };
    const history = [...messages, userMsg];
    setMessages(history);
    setInput(''); setAttachments([]);
    // الجلسة الطويلة: يُرسَل للخادم آخر 20 رسالة فقط
    const toSend = history.slice(-20);

    // Pollinations يُستدعى من المتصفح مباشرة
    if (modelId === 'openai-fast' && !compare) {
      try {
        const reply = await callPollinationsClient(typeof userMsg.content === 'string' ? userMsg.content : text);
        const done = [...history, { role: 'assistant', content: reply, meta: { providerUsed: 'pollinations', modelUsed: 'openai-fast' } }];
        setMessages(done); saveSession(id, done);
      } catch (e) { setError(String(e.message || e)); }
      finally { setBusy(false); }
      return;
    }

    if (compare) {
      // وضع المقارنة: نفس السؤال لنموذجين (JSON غير متدفق)
      const results = await Promise.all([modelId, compareModelId].map(async (mid) => {
        try {
          const res = await fetch('/api/chat', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ messages: toSend, modelId: mid, lang: 'ar', deepThinking, stream: false })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'خطأ ' + res.status);
          return { model: mid, content: data.content, provider: data.providerUsed, ok: true };
        } catch (e) { return { model: mid, content: 'فشل: ' + String(e.message || e), ok: false }; }
      }));
      const done = [...history, { role: 'assistant', content: '', compare: results, meta: { compare: true } }];
      setMessages(done); saveSession(id, done);
      setBusy(false);
      return;
    }

    // المسار العادي: بث
    let acc = '';
    const assistantMsg = { role: 'assistant', content: '', meta: {} };
    setMessages([...history, assistantMsg]);
    try {
      const meta = await sendOne(modelId, toSend, (delta) => {
        acc += delta;
        setMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = { role: 'assistant', content: acc, meta: {} };
          return next;
        });
      });
      const done = [...history, { role: 'assistant', content: acc, meta }];
      setMessages(done); saveSession(id, done);
      if (meta && meta.fallbackFrom) setError('ملاحظة: تراجع الراوتر من ' + (meta.fallbackFrom.model || meta.fallbackFrom.provider) + ' إلى ' + (meta.modelUsed || '') + ' — النموذج الأول لم يجب، فأُجيب بالنموذج التالي.');
    } catch (e) {
      const data = e.data || {};
      if (data.clientFallback === 'pollinations' || data.error?.includes('Pollinations')) {
        // احتياطي العميل: جرّب Pollinations من المتصفح
        try {
          const reply = await callPollinationsClient(text);
          const done = [...history, { role: 'assistant', content: reply, meta: { providerUsed: 'pollinations', modelUsed: 'openai-fast' } }];
          setMessages(done); saveSession(id, done);
          setError('الخوادم المجانية ممتلئة الآن — أُجيب عبر Pollinations من متصفحك (حدّ 100/IP/يوم).');
        } catch (e2) { setError(String(e2.message || e2)); setMessages(history); }
      } else {
        setError(String(e.message || e));
        setMessages(history);
      }
    } finally { setBusy(false); }
  };

  const freeModels = models.filter((m) => m.tier === 'free');
  const proModels = models.filter((m) => m.tier === 'pro');
  const selected = models.find((m) => m.id === modelId);

  return (
    <div className="chat-wrap void-panel">
      <div className="chat-toolbar">
        <select value={modelId} onChange={(e) => setModelId(e.target.value)} aria-label="اختر النموذج">
          <option value="auto">⚡ تلقائي — الأقوى المتاح</option>
          <optgroup label="مجاني">
            {freeModels.map((m) => (
              <option key={m.provider + ':' + m.id} value={m.id}>{m.label} — {m.badge}</option>
            ))}
          </optgroup>
          {proModels.length > 0 && (
            <optgroup label="Pro — حدود أعلى وأولوية">
              {proModels.map((m) => (
                <option key={m.provider + ':' + m.id} value={m.id}>{m.label} — {m.badge}</option>
              ))}
            </optgroup>
          )}
        </select>
        {selected && <span className={selected.tier === 'pro' ? 'badge-pro' : 'badge-free'}>{selected.tier === 'pro' ? 'Pro' : 'مجاني'} · {selected.limits}</span>}
        <label style={{ fontSize: 13, color: 'var(--void-muted)' }}>
          <input type="checkbox" checked={deepThinking} onChange={(e) => setDeepThinking(e.target.checked)} /> تفكير عميق
        </label>
        <label style={{ fontSize: 13, color: 'var(--void-muted)' }}>
          <input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} /> مقارنة ⚔️
        </label>
        {compare && (
          <select value={compareModelId} onChange={(e) => setCompareModelId(e.target.value)} aria-label="النموذج الثاني للمقارنة">
            {models.map((m) => (
              <option key={'c:' + m.provider + ':' + m.id} value={m.id}>{m.label}</option>
            ))}
          </select>
        )}
        <button className="void-btn" onClick={newChat}>+ محادثة جديدة</button>
      </div>

      <div className="chat-scroll" ref={scrollRef}>
        {messages.length === 0 && (
          <div className="chat-empty">
            <b>VOID — الفراغ الذي يجيب.</b><br />
            اسأل عن البرمجة المعقدة، ارفع صوراً أو فيديو للتحليل، أو جرّب تحدي اليوم.<br />
            كل النماذج بلا مفاتيح وبلا تسجيل (Workers AI + Pollinations) — حصتك 15 رسالة/يوم، وبركة الموقع الكلية نحو 50–150 محادثة/يوم للجميع. اختر «تلقائي» ليختار الراوتر الأقوى المتاح.
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={'msg ' + m.role}>
            {m.compare ? (
              <div className="compare-grid">
                {m.compare.map((r, j) => (
                  <div key={j}>
                    <b>{r.model}</b> {r.provider ? '(' + r.provider + ')' : ''}
                    <div>{renderMessage(r.content)}</div>
                  </div>
                ))}
              </div>
            ) : (
              <>
                {typeof m.content === 'string' ? renderMessage(m.content) : renderMessage(m.content.filter((p) => p.type === 'text').map((p) => p.text).join('\n'))}
                {m.attachments && m.attachments.map((a, j) => (
                  <img key={j} className="attached" src={a.dataUrl} alt={a.name || 'مرفق'} />
                ))}
                {m.meta?.modelUsed && <div className="msg-meta">{m.meta.providerUsed} · {m.meta.modelUsed}</div>}
              </>
            )}
          </div>
        ))}
        {busy && <div className="msg assistant">… يكتب</div>}
        {error && <div className="msg assistant"><span className="msg-err">{error}</span></div>}
      </div>

      <div className="chat-input-bar">
        {attachments.length > 0 && (
          <div className="attach-preview">
            {attachments.map((a, i) => (
              <div key={i} className="attach-chip">
                <img src={a.dataUrl} alt={a.name} />
                <button onClick={() => setAttachments((p) => p.filter((_, j) => j !== i))} aria-label="إزالة">✕</button>
                <div className="cap">{a.kind === 'frame' ? 'إطار @' + a.atSeconds + 's' : 'صورة'}</div>
              </div>
            ))}
          </div>
        )}
        <div className="chat-input-row">
          <label className="void-btn" title="رفع صور (4 كحد أقصى)">🖼️
            <input type="file" accept="image/*" multiple hidden onChange={(e) => { onPickImages(e.target.files || []); e.target.value = ''; }} />
          </label>
          <label className="void-btn" title="رفع فيديو — تُستخرج إطارات 1fps">🎬
            <input type="file" accept="video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onPickVideo(f); e.target.value = ''; }} />
          </label>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder="اكتب سؤالك… (Enter للإرسال، Shift+Enter لسطر جديد)"
            rows={2}
          />
          <button className="void-btn primary" onClick={send} disabled={busy}>{busy ? '…' : 'إرسال'}</button>
        </div>
      </div>
      <div className="honesty-strip">
        الطبقة المجانية بلا مفاتيح وبلا تسجيل: نماذج مفتوحة (Workers AI + Pollinations) ببرومبت متساهل — ليست بلا قيود تماماً. بركة الموقع نحو 50–150 محادثة/يوم للجميع. المقايضة: أقوى مبرمج مجاني (Gemini 3.8 Flash) غير متاح بلا مفتاح.
      </div>
    </div>
  );
}
