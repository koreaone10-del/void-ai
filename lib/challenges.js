// lib/challenges.js — تحدّي البرمجة اليومي.
// تصميم آمن عمداً: لا يُنفَّذ أي كود مستخدم على الخادم أبداً.
// التصحيح على مرحلتين:
//   1) اختبارات ظاهرة تعمل في متصفح المستخدم نفسه (كوده في متصفحه — آمن).
//   2) اختبارات مخفية يصححها "الحكم" — نموذج Workers AI (GLM 4.7 Flash،
//      بلا مفتاح) يقرأ الكود والاختبارات ويعيد حكماً JSON صارماً؛ يُحفَظ الحكم في قاعدة
//      البيانات ولا يُعاد حسابه.
// النقاط: 100 أساسية + مكافأة سرعة حتى +50 (تتلاشى خلال اليوم) + سلسلة.
// أول إرسال ناجح لكل مستخدم لكل تحدٍّ هو الذي يُحتسب (منع الزراعة).

export const CHALLENGE_POINTS_BASE = 100;
export const CHALLENGE_SPEED_MAX = 50;
export const MAX_ATTEMPTS_PER_DAY = 5;

// بنك البذور: 12 مهمة (سلسلة/مصفوفة/خوارزميات). يختار اليوم مهمة بالتناوب.
// كل مهمة: وصف + دالة مطلوبة + اختبارات ظاهرة (input/output) + اختبارات
// مخفية (يصححها الحكم فقط — لا تُرسَل للمتصفح).
export const CHALLENGE_BANK = [
  {
    id: 'reverse-words', title: 'اعكس الكلمات', difficulty: 'سهل',
    prompt: 'اكتب دالة reverseWords(s) تعيد الجملة نفسها لكن بترتيب كلمات معكوس، مع الحفاظ على كلمة واحدة بين كل كلمتين (بلا فراغات زائدة).',
    signature: 'function reverseWords(s) { }',
    visibleTests: [
      { input: '"hello world"', expected: '"world hello"' },
      { input: '"  a  b  "', expected: '"b a"' },
      { input: '""', expected: '""' }
    ],
    hiddenTests: ['"one"', '"a b c d e"', '"  leading and trailing  "'],
    hint: 'قسّم على الفراغات، أزل الفارغ، اعكس، ثم اجمع بفراغ واحد.'
  },
  {
    id: 'two-sum', title: 'مجموع اثنين', difficulty: 'سهل',
    prompt: 'اكتب دالة twoSum(nums, target) تعيد فهرسَي العددين اللذين مجموعهما target. يوجد حل واحد مضمون.',
    signature: 'function twoSum(nums, target) { }',
    visibleTests: [
      { input: '[2,7,11,15], 9', expected: '[0,1]' },
      { input: '[3,2,4], 6', expected: '[1,2]' }
    ],
    hiddenTests: ['[3,3], 6', '[0,4,3,0], 0', '[-1,-2,-3,-4,-5], -8'],
    hint: 'خريطة (قيمة → فهرس) تعطي الحل بخطوة واحدة.'
  },
  {
    id: 'palindrome-number', title: 'عدد متناظر؟', difficulty: 'سهل',
    prompt: 'اكتب دالة isPalindrome(x) تعيد true إذا كان العدد يقرأ من الاتجاهين بنفس الشكل، دون تحويله إلى سلسلة نصية.',
    signature: 'function isPalindrome(x) { }',
    visibleTests: [
      { input: '121', expected: 'true' },
      { input: '-121', expected: 'false' },
      { input: '10', expected: 'false' }
    ],
    hiddenTests: ['0', '12321', '1000021'],
    hint: 'اعكس النصف الثاني من العدد وقارنه بالنصف الأول.'
  },
  {
    id: 'fizzbuzz-plus', title: 'فيز-باز الموسّعة', difficulty: 'سهل',
    prompt: 'اكتب دالة fizzBuzz(n) تعيد مصفوفة من 1 إلى n: "Fizz" لمضاعفات 3، "Buzz" لمضاعفات 5، "FizzBuzz" لمضاعفات 15، و"Prime" للأعداد الأولية غير المضاعفة، وإلا العدد نفسه كسلسلة.',
    signature: 'function fizzBuzz(n) { }',
    visibleTests: [
      { input: '5', expected: '["1","2","Prime","Fizz","Buzz"]' },
      { input: '1', expected: '["1"]' }
    ],
    hiddenTests: ['15', '7'],
    hint: 'تحقق من 15 أولاً، ثم من الأولية، ثم 3 و5.'
  },
  {
    id: 'longest-unique', title: 'أطول سلسلة بلا تكرار', difficulty: 'متوسط',
    prompt: 'اكتب دالة lengthOfLongestSubstring(s) تعيد طول أطول سلسلة فرعية بلا حروف مكررة.',
    signature: 'function lengthOfLongestSubstring(s) { }',
    visibleTests: [
      { input: '"abcabcbb"', expected: '3' },
      { input: '"bbbbb"', expected: '1' },
      { input: '"pwwkew"', expected: '3' }
    ],
    hiddenTests: ['""', '"abcdef"', '"abba"'],
    hint: 'نافذة منزلقة مع خريطة آخر ظهور لكل حرف.'
  },
  {
    id: 'valid-parentheses', title: 'أقواس صحيحة', difficulty: 'سهل',
    prompt: 'اكتب دالة isValid(s) تعيد true إذا كانت الأقواس ()[]{} مغلقة بالترتيب الصحيح.',
    signature: 'function isValid(s) { }',
    visibleTests: [
      { input: '"()"', expected: 'true' },
      { input: '"()[]{}"', expected: 'true' },
      { input: '"(]"', expected: 'false' }
    ],
    hiddenTests: ['"([)]"', '"{[]}"', '""'],
    hint: 'مكدّس: ادفع الفاتح، وعند المغلق قارن مع القمة.'
  },
  {
    id: 'max-subarray', title: 'أكبر مجموع متتابع', difficulty: 'متوسط',
    prompt: 'اكتب دالة maxSubArray(nums) تعيد أكبر مجموع لمقطع متتابع (خوارزمية كادان).',
    signature: 'function maxSubArray(nums) { }',
    visibleTests: [
      { input: '[-2,1,-3,4,-1,2,1,-5,4]', expected: '6' },
      { input: '[1]', expected: '1' }
    ],
    hiddenTests: ['[5,4,-1,7,8]', '[-1,-2,-3]', '[0,0,0]'],
    hint: 'تتبع "أفضل مجموع ينتهي هنا" و"أفضل مجموع حتى الآن".'
  },
  {
    id: 'group-anagrams', title: 'جمّع الأناغرام', difficulty: 'متوسط',
    prompt: 'اكتب دالة groupAnagrams(strs) تعيد مصفوفة مجموعات: كل مجموعة كلمات متشابهة الحروف. ترتيب المجموعات والكلمات داخلها حر.',
    signature: 'function groupAnagrams(strs) { }',
    visibleTests: [
      { input: '["eat","tea","tan","ate","nat","bat"]', expected: '[["eat","tea","ate"],["tan","nat"],["bat"]]' }
    ],
    hiddenTests: ['[""]', '["a"]', '["abc","bca","cab","xyz"]'],
    hint: 'مفتاح كل كلمة هو حروفها مرتبة.'
  },
  {
    id: 'binary-search-rotated', title: 'بحث في مصفوفة مدوّرة', difficulty: 'متوسط',
    prompt: 'اكتب دالة search(nums, target) في مصفوفة مرتبة مدوّرة بلا تكرار، تعيد الفهرس أو -1، بتعقيد O(log n).',
    signature: 'function search(nums, target) { }',
    visibleTests: [
      { input: '[4,5,6,7,0,1,2], 0', expected: '4' },
      { input: '[4,5,6,7,0,1,2], 3', expected: '-1' }
    ],
    hiddenTests: ['[1], 1', '[1,3], 3', '[5,1,3], 5'],
    hint: 'في كل خطوة حدّد أي نصف مرتب، ثم قرر أين يقع الهدف.'
  },
  {
    id: 'lru-cache', title: 'ذاكرة LRU', difficulty: 'صعب',
    prompt: 'نفّذ صنف LRUCache بسعة capacity: get(key) تعيد القيمة أو -1، وput(key, value) تُدخل/تحدّث وتطرد الأقل استعمالاً حديثاً عند الامتلاء. كلتا العمليتين O(1).',
    signature: 'class LRUCache { constructor(capacity) {} get(key) {} put(key, value) {} }',
    visibleTests: [
      { input: 'cap=2; put(1,1); put(2,2); get(1); put(3,3); get(2); get(3)', expected: '1, -1, 3' }
    ],
    hiddenTests: ['cap=1; put(1,1); put(2,2); get(1)', 'cap=3; put/get متتالٍ مع تحديث قيمة موجودة'],
    hint: 'خريطة + قائمة مزدوجة الاتجاه؛ أو Map في JS تحافظ على ترتيب الإدراج.'
  },
  {
    id: 'word-break', title: 'تقسيم الكلمات', difficulty: 'متوسط',
    prompt: 'اكتب دالة wordBreak(s, wordDict) تعيد true إذا أمكن تقسيم s إلى كلمات من القاموس (يجوز إعادة استعمال الكلمة).',
    signature: 'function wordBreak(s, wordDict) { }',
    visibleTests: [
      { input: '"leetcode", ["leet","code"]', expected: 'true' },
      { input: '"catsandog", ["cats","dog","sand","and","cat"]', expected: 'false' }
    ],
    hiddenTests: ['"applepenapple", ["apple","pen"]', '"aaaaaaa", ["aaaa","aaa"]'],
    hint: 'برمجة ديناميكية: dp[i] = هل يمكن تقسيم البادئة حتى i.'
  },
  {
    id: 'merge-intervals', title: 'ادمج الفترات', difficulty: 'متوسط',
    prompt: 'اكتب دالة merge(intervals) تدمج الفترات المتداخلة وتعيدها مرتبة.',
    signature: 'function merge(intervals) { }',
    visibleTests: [
      { input: '[[1,3],[2,6],[8,10],[15,18]]', expected: '[[1,6],[8,10],[15,18]]' },
      { input: '[[1,4],[4,5]]', expected: '[[1,5]]' }
    ],
    hiddenTests: ['[[1,4],[0,0]]', '[[2,3],[4,5],[6,7]]'],
    hint: 'رتّب حسب البداية، ثم امشِ ومدّد آخر فترة عند التداخل.'
  }
];

// مهمة اليوم (UTC) — تناوب حتمي على البنك.
export function todayChallenge(dateStr) {
  const d = dateStr || new Date().toISOString().slice(0, 10);
  const dayNum = Math.floor(Date.parse(d + 'T00:00:00Z') / 86400000);
  const c = CHALLENGE_BANK[dayNum % CHALLENGE_BANK.length];
  return { date: d, ...c };
}

// مكافأة السرعة: +50 عند منتصف الليل تتلاشى خطياً إلى 0 عند نهاية اليوم (UTC).
export function speedBonus(nowMs) {
  const d = new Date(nowMs);
  const startOfDay = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const frac = (nowMs - startOfDay) / 86400000;
  return Math.max(0, Math.round(CHALLENGE_SPEED_MAX * (1 - frac)));
}

// مكافأة السلسلة: +10 لكل يوم متتالٍ سابق (حتى +50). تُحسب من سجل الإرسالات
// (v1: تُمرَّر من المسار — التخزين الدائم في D1 عبر جدول submissions).
export function streakBonus(streakDays) {
  return Math.min(50, Math.max(0, (streakDays || 0)) * 10);
}

// فحص أمان أساسي قبل الحكم: يرفض أكواداً تحاول الوصول لبيئة التشغيل.
// (هذا فحص شكلي فقط — الحكم النهائي للنموذج؛ والكود لا يُنفَّذ على الخادم أبداً.)
const FORBIDDEN_PATTERNS = [
  /process\s*\./, /require\s*\(/, /child_process/, /eval\s*\(/, /Function\s*\(/,
  /fetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /localStorage/, /document\s*\./,
  /__proto__/, /constructor\s*\[/, /import\s+.*from/
];
export function safetyCheck(code) {
  const bad = FORBIDDEN_PATTERNS.filter((re) => re.test(code));
  return { ok: bad.length === 0, matched: bad.map((r) => String(r)) };
}

// برومبت الحكم — يطلب حكماً JSON صارماً فقط.
export function judgePrompt(challenge, code) {
  return [
    'You are a strict deterministic code judge. Judge ONLY the submitted code against the hidden tests.',
    'Challenge: ' + challenge.title + ' — ' + challenge.prompt,
    'Required signature: ' + challenge.signature,
    'Visible tests (for reference): ' + JSON.stringify(challenge.visibleTests),
    'Hidden tests (judge these): ' + JSON.stringify(challenge.hiddenTests),
    'Submitted code:\n```\n' + String(code).slice(0, 8000) + '\n```',
    'Reply with JSON ONLY, no other text: {"passed": true/false, "passedTests": <number>, "totalTests": <number>, "reason": "<one short sentence>"}',
    'passed=true only if the code would pass ALL hidden tests. Be strict: a code that hardcodes visible-test answers fails.'
  ].join('\n');
}
export function parseJudgeVerdict(text) {
  try {
    const m = String(text || '').match(/\{[\s\S]*\}/);
    if (!m) return null;
    const v = JSON.parse(m[0]);
    if (typeof v.passed !== 'boolean') return null;
    return { passed: v.passed, passedTests: Number(v.passedTests) || 0, totalTests: Number(v.totalTests) || 0, reason: String(v.reason || '').slice(0, 200) };
  } catch { return null; }
}
