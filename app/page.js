'use client';
import { useEffect, useState } from 'react';
import { useSession, signIn, signOut } from 'next-auth/react';
import Chat from '@/components/Chat';
import Challenge from '@/components/Challenge';
import Leaderboard from '@/components/Leaderboard';
import Pricing from '@/components/Pricing';

const TABS = [
  { id: 'chat', label: '💬 المحادثة' },
  { id: 'challenge', label: '🏆 تحدي اليوم' },
  { id: 'leaderboard', label: '👑 الصدارة' },
  { id: 'pricing', label: '👑 الأسعار' }
];

export default function Home() {
  const [tab, setTab] = useState('chat');
  const { data: session } = useSession();
  // هل Google OAuth مفعّل فعلاً؟ يُقرأ من /api/auth/providers (نقطة
  // next-auth المدمجة): بلا OAuth تعيد {} — وعندها يُخفى زر الدخول
  // تماماً ويعمل الموقع كاملاً في وضع الضيف. null = لم يُعرف بعد.
  const [oauthOn, setOauthOn] = useState(null);

  useEffect(() => {
    fetch('/api/auth/providers')
      .then((r) => r.json())
      .then((p) => setOauthOn(!!p?.google))
      .catch(() => setOauthOn(false));
  }, []);

  return (
    <div className="void-app">
      <header className="void-header">
        <div className="void-logo">VO<span>I</span>D</div>
        <span className="void-tag">الفراغ الذي يجيب</span>
        <span className="void-tag">عربي · موبايل أولاً</span>
        <div className="spacer" />
        {session?.user ? (
          <>
            <span style={{ fontSize: 13, color: 'var(--void-muted)' }}>{session.user.email}</span>
            <button className="void-btn" onClick={() => signOut()}>خروج</button>
          </>
        ) : oauthOn ? (
          <button className="void-btn" onClick={() => signIn('google')}>دخول بـ Google</button>
        ) : oauthOn === false ? (
          <span style={{ fontSize: 13, color: 'var(--void-muted)' }}>وضع الضيف — بلا تسجيل</span>
        ) : null}
      </header>

      <nav className="void-tabs">
        {TABS.map((t) => (
          <button key={t.id} className={'void-tab' + (tab === t.id ? ' active' : '')} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      <main className="void-main">
        {tab === 'chat' && <Chat />}
        {tab === 'challenge' && <Challenge oauthOn={oauthOn} />}
        {tab === 'leaderboard' && <Leaderboard oauthOn={oauthOn} />}
        {tab === 'pricing' && <Pricing />}
      </main>
    </div>
  );
}
