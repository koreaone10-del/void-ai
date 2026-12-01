-- db/schema.sql — مخطط VOID (يعمل على Cloudflare D1 وعلى Turso/libSQL — SQLite).
-- نفّذه مرة واحدة:
--   D1:      npx wrangler d1 execute void-db --file=db/schema.sql
--   Turso:   turso db shell void-db < db/schema.sql
-- ثم بدّل المحول في lib/db.js من الذاكرة إلى D1/Turso (التعليمات هناك).
-- لا تُخزَّن أي مفاتيح API هنا أبداً.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,              -- 'user:email@example.com'
  email TEXT NOT NULL,
  handle TEXT,                      -- اسم العرض (مقنّع في الصدارة)
  plan TEXT NOT NULL DEFAULT 'free',-- 'free' | 'pro'
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- الاشتراكات المدفوعة (تفعيل واحد لكل دفعة موثقة).
CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_key TEXT NOT NULL,
  plan TEXT NOT NULL,               -- 'pro'
  txid TEXT NOT NULL UNIQUE,        -- يمنع الإنفاق المزدوج على مستوى قاعدة البيانات
  starts_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_subs_user ON subscriptions(user_key);
CREATE INDEX IF NOT EXISTS idx_subs_expires ON subscriptions(expires_at);

-- سجل TXID المستعملة — الحارس الحقيقي ضد إعادة استعمال المعاملة نفسها.
CREATE TABLE IF NOT EXISTS used_txids (
  txid TEXT PRIMARY KEY,            -- 64 حرفاً ست عشرياً (صغيرة)
  plan TEXT NOT NULL,
  email TEXT,
  from_address TEXT,
  used_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- الرصيد اليومي على الخادم (بديل D1 لعدادات الذاكرة في lib/caps.js).
CREATE TABLE IF NOT EXISTS daily_caps (
  day TEXT NOT NULL,                -- 'YYYY-MM-DD' (UTC)
  user_key TEXT NOT NULL,
  kind TEXT NOT NULL,               -- 'messages' | 'images' | 'challenge:<id>'
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, user_key, kind)
);

-- تحديات البرمجة (تُزرع من lib/challenges.js — البنك ثابت في الكود).
CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,               -- 'YYYY-MM-DD' (UTC)
  title TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  points_base INTEGER NOT NULL DEFAULT 100
);
CREATE INDEX IF NOT EXISTS idx_challenges_date ON challenges(date);

-- إرسالات التحدي (صف لكل محاولة؛ النجاح الأول فقط يُحتسب).
CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_key TEXT NOT NULL,
  challenge_id TEXT NOT NULL,
  date TEXT NOT NULL,
  code TEXT NOT NULL,
  passed INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0,
  judge TEXT,
  reason TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_subs_challenge ON submissions(challenge_id, date, user_key);

-- النقاط اليومية (مجموع أول نجاح لكل مستخدم لكل يوم).
CREATE TABLE IF NOT EXISTS daily_scores (
  date TEXT NOT NULL,
  user_key TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (date, user_key)
);

-- لوحة الصدارة اليومية (تُقرأ مباشرة — لا حاجة لجدول منفصل).
-- SELECT user_key, points FROM daily_scores WHERE date = ?
-- ORDER BY points DESC LIMIT 100;
-- رتبة مستخدم:
-- SELECT COUNT(*) + 1 FROM daily_scores WHERE date = ? AND points > (
--   SELECT points FROM daily_scores WHERE date = ? AND user_key = ?);
