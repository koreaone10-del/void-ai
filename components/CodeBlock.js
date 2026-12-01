'use client';
import { useMemo, useState } from 'react';

// كتلة كود سريعة للأكواد الطويلة جداً:
// - عرض نافذة من السطور (150 سطراً) مع زر "عرض الكل" — لا يُرسم آلاف
//   السطور دفعة واحدة فتتجمد الصفحة.
// - تلوين خفيف بتعابير نمطية (v1) — للترقية لاحقاً إلى shiki/prism.
// - زر نسخ + أرقام سطور + اتجاه LTR دائم.
const WINDOW = 150;

const KEYWORDS = /\b(const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|class|extends|new|try|catch|finally|throw|import|from|export|default|async|await|typeof|instanceof|in|of|this|void|delete|yield|static|get|set|def|lambda|pass|elif|except|raise|with|as|None|True|False|and|or|not|is|in|print|public|private|protected|void|int|String|boolean|fn|let|mut|struct|impl|pub|use|match|echo|foreach|namespace)\b/g;
const STRINGS = /("[^"\n]*"|'[^'\n]*'|`[^`]*`)/g;
const COMMENTS = /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)/g;
const NUMBERS = /\b(\d+(?:\.\d+)?)\b/g;
const FUNCS = /\b([A-Za-z_$][\w$]*)(?=\s*\()/g;

function highlightLine(line) {
  // ترتيب آمن: نعلّم أولاً ثم نركّب — نستعمل فواصل نادرة كعلامات.
  const marks = [];
  const take = (re, cls) => {
    line = line.replace(re, (m) => {
      marks.push({ cls, text: m });
      return '\u0001' + (marks.length - 1) + '\u0002';
    });
  };
  take(COMMENTS, 'tok-c');
  take(STRINGS, 'tok-s');
  take(KEYWORDS, 'tok-k');
  take(NUMBERS, 'tok-n');
  take(FUNCS, 'tok-f');
  const parts = line.split(/(\u0001\d+\u0002)/g);
  return parts.map((p, i) => {
    const m = p.match(/^\u0001(\d+)\u0002$/);
    if (!m) return <span key={i}>{p}</span>;
    const mark = marks[Number(m[1])];
    return <span key={i} className={mark.cls}>{mark.text}</span>;
  });
}

export default function CodeBlock({ code, lang }) {
  const lines = useMemo(() => String(code || '').split('\n'), [code]);
  const [showAll, setShowAll] = useState(false);
  const [copied, setCopied] = useState(false);
  const visible = showAll ? lines : lines.slice(0, WINDOW);

  const copy = async () => {
    try { await navigator.clipboard.writeText(String(code || '')); } catch {
      const ta = document.createElement('textarea');
      ta.value = String(code || '');
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch {}
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="codeblock">
      <div className="codeblock-head">
        <span>{lang || 'code'}</span>
        <span>· {lines.length} سطر</span>
        <span className="spacer" />
        {lines.length > WINDOW && !showAll && (
          <button onClick={() => setShowAll(true)}>عرض الكل ({lines.length} سطر)</button>
        )}
        {lines.length > WINDOW && showAll && (
          <button onClick={() => setShowAll(false)}>طيّ</button>
        )}
        <button onClick={copy}>{copied ? '✓ نُسخ' : 'نسخ'}</button>
      </div>
      <div className="codeblock-body">
        <table>
          <tbody>
            {visible.map((line, i) => (
              <tr key={i}>
                <td className="ln">{i + 1}</td>
                <td>{highlightLine(line || ' ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
