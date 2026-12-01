// lib/leaderboard.js — لوحة الصدارة الحية: تصميم Upstash Redis.
// في v1 يعمل هذا الملف كمرآة في الذاكرة (نفس واجهة Redis) حتى لا يتوقف
// الموقع إن لم تُضبط Upstash بعد. عند ضبط UPSTASH_REDIS_REST_URL و
// UPSTASH_REDIS_REST_TOKEN، بدّل `redis` إلى استدعاءات REST الحقيقية —
// الواجهة نفسها (zadd / zrevrange / zrevrank) فلا يتغير أي مسار API.
//
// تصميم Redis (من البحث 2026-12-01):
//   ZADD lb:<YYYY-MM-DD> <points> <userKey>   — إضافة نقاط (أول نجاح فقط)
//   ZREVRANGE lb:<date> 0 99 WITHSCORES       — أعلى 100
//   ZREVRANK lb:<date> <userKey>              — رتبة مستخدم
//   EXPIRE lb:<date> 172800                    — احتفظ بيومين ثم احذف
// الحد المجاني: 500,000 أمر/شهر (~16 ألف/يوم) — كافٍ لموقع صغير.
// الدفعات: اجمع النقاط في D1 (المصدر الحقيقي) واعكسها في Redis للقراءة السريعة.
// خبّئ أعلى 100 المعروضة 60 ثانية حتى لا يحترق حد القراءة في يوم مزدحم.

import { db } from './db.js';

const memBoards = new Map(); // date -> Map(userKey -> points)

export async function addPoints(date, userKey, points) {
  const total = await db.addScore(date, userKey, points);
  const board = memBoards.get(date) || new Map();
  board.set(userKey, total);
  memBoards.set(date, board);
  // TODO (Upstash): POST {url}/zadd/lb:{date}/{points}/{userKey} ثم expire
  return total;
}
export async function top(date, limit = 100) {
  // v1: من مرآة الذاكرة (= D1 عبر db.topScores). خبّئ النتيجة 60 ثانية
  // في طبقة العرض (المسار) لا هنا.
  const rows = await db.topScores(date, limit);
  return rows.map((r, i) => ({ rank: i + 1, userKey: r.userKey, points: r.points }));
}
export async function rankOf(date, userKey) {
  return db.rankOf(date, userKey);
}
