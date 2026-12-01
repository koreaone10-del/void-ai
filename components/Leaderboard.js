'use client';
import { useEffect, useState } from 'react';

export default function Leaderboard({ oauthOn }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/leaderboard').then((r) => r.json()).then(setData).catch((e) => setError(String(e.message || e)));
  }, []);

  if (error) return <div className="section void-panel"><p style={{ color: 'var(--void-danger)' }}>{error}</p></div>;
  if (!data) return <div className="section void-panel"><p>… تتحمل الصدارة</p></div>;

  return (
    <div className="section void-panel">
      <h2>👑 لوحة الصدارة — {data.date}</h2>
      {data.yourRank && <p>رتبتك اليوم: <b>#{data.yourRank}</b> — نقاطك: <b>{data.yourPoints ?? 0}</b></p>}
      {!data.yourRank && (oauthOn === false
        ? <p>شارك في تحدي اليوم لتظهر رتبتك هنا (بهوية جهازك).</p>
        : <p>سجّل الدخول بـ Google وشارك في تحدي اليوم لتظهر رتبتك هنا.</p>)}
      {data.top.length === 0 ? (
        <p>لا نقاط بعد اليوم — كُن أول من يحل التحدي!</p>
      ) : (
        <table className="lb-table">
          <thead><tr><th>#</th><th>المستخدم</th><th>النقاط</th></tr></thead>
          <tbody>
            {data.top.map((r) => (
              <tr key={r.rank}><td>{r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : r.rank}</td><td>{r.handle}</td><td>{r.points}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      <p>تُحدَّث كل دقيقة. النقاط من أول نجاح لكل مستخدم في تحدي اليوم.</p>
    </div>
  );
}
