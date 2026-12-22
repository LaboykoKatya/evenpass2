// Аналіз тексту, який нейромережа розпізнала на фото документа, і рішення щодо пільги.
//
//   S = 0.35·T + 0.35·N + 0.20·D + 0.10·C
//
// T — тип документа відповідає пільзі, N — ПІБ із заявки знайдено на фото,
// D — номер документа знайдено на фото (0 або 1), C — упевненість нейромережі (0..1).
//
// Рішення:
//   approved — S ≥ 0.85 і всі перевірки пройдено;
//   rejected — S < 0.35: на фото немає ні потрібного документа, ні ПІБ;
//   review   — решта випадків, заявку розглядає адміністратор.
//
// Слова порівнюються нечітко (відстань Левенштейна), бо розпізнавання може помилитися в літері.
// Алгоритм не визначає підробки: він лише звіряє дані заявки з текстом на фото.

export const WEIGHTS = { type: 0.35, name: 0.35, number: 0.2, confidence: 0.1 };
export const APPROVE_FROM = 0.85;
export const REJECT_BELOW = 0.35;
const WORD_OK = 0.8; // частка збігу, від якої перевірку пройдено
const NOISE = 0.7; // слабший збіг вважається випадковим і дає 0

// Ознаки документа: достатньо, щоб знайшлися всі слова хоча б одного набору
const DOC_WORDS = {
  student: [['студентський'], ['студента']],
  pensioner: [['пенсійне'], ['пенсіонера']],
  military: [['військовий', 'квиток'], ['учасника', 'бойових'], ['військовослужбовця']],
};

export function levenshtein(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

// Схожість слів: 1 — однакові, 0 — нічого спільного
export function similarity(a, b) {
  const longest = Math.max(a.length, b.length);
  return longest === 0 ? 0 : 1 - levenshtein(a, b) / longest;
}

// Слова в нижньому регістрі; апострофи прибираються, бо їх пишуть по-різному
export function words(text) {
  return String(text ?? '').toLowerCase().replace(/['’ʼ`]/g, '').match(/\p{L}{2,}/gu) || [];
}

function bestMatch(word, candidates) {
  const best = candidates.reduce((max, c) => Math.max(max, similarity(word, c)), 0);
  return best >= NOISE ? best : 0;
}

export function typeScore(category, textWords) {
  return Math.max(...DOC_WORDS[category].map((set) => Math.min(...set.map((w) => bestMatch(w, textWords)))));
}

export function nameScore(fullName, textWords) {
  const parts = words(fullName);
  if (parts.length < 2) return 0; // самого прізвища недостатньо
  return parts.reduce((sum, p) => sum + bestMatch(p, textWords), 0) / parts.length;
}

// Однакові на вигляд символи (кирилиця, латиниця, цифри) зводяться до одного
const LOOKALIKE = {
  А: 'A', В: 'B', Е: 'E', І: '1', I: '1', К: 'K', М: 'M', Н: 'H', О: '0', O: '0', Р: 'P', С: 'C', Т: 'T', Х: 'X', З: '3',
};
const canonical = (s) => [...String(s).toUpperCase()].map((c) => LOOKALIKE[c] || c).join('').replace(/[^\p{L}\d]/gu, '');
const DATE = /(\d{2})[./-](\d{2})[./-](\d{4})/g;

export function hasNumber(docNumber, text) {
  const number = canonical(docNumber);
  // Дати прибираємо, щоб рік не зійшов за номер документа
  return number.length >= 4 && canonical(String(text).replace(DATE, ' ')).includes(number);
}

// «Дійсний до 30.06.2027»: true — строк минув, false — чинний, null — строку на фото немає
export function isExpired(text, now = new Date()) {
  const m = /(?<!\p{L})до\s*:?\s*(\d{2})[./-](\d{2})[./-](\d{4})/iu.exec(text);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]) + 1)) <= now;
}

// Спрощена транслітерація: в акаунтах Google ім'я часто записане латиницею
const LATIN = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l',
  м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia',
};
const toLatin = (w) => [...w].map((c) => LATIN[c] ?? c).join('');

// Ім'я в акаунті належить тій самій людині, якщо збігаються щонайменше два слова (прізвище та ім'я)
export function sameOwner(accountName, fullName) {
  const doc = words(fullName).map(toLatin);
  return words(accountName).map(toLatin).filter((w) => bestMatch(w, doc) > 0).length >= 2;
}

// input: { category, fullName, docNumber, accountName, usedByOther, text, confidence }
export function evaluateDocument(input, now = new Date()) {
  const textWords = words(input.text);
  const type = typeScore(input.category, textWords);
  const name = nameScore(input.fullName, textWords);
  const number = hasNumber(input.docNumber, input.text) ? 1 : 0;
  const score = WEIGHTS.type * type + WEIGHTS.name * name + WEIGHTS.number * number + WEIGHTS.confidence * input.confidence;

  const checks = [
    { id: 'type', ok: type >= WORD_OK },
    { id: 'name', ok: name >= WORD_OK },
    { id: 'number', ok: number === 1 },
    { id: 'expiry', ok: isExpired(input.text, now) !== true },
    { id: 'account', ok: sameOwner(input.accountName, input.fullName) },
    { id: 'unique', ok: !input.usedByOther },
  ];
  let verdict = 'review';
  if (score < REJECT_BELOW) verdict = 'rejected';
  else if (score >= APPROVE_FROM && checks.every((c) => c.ok)) verdict = 'approved';
  return { verdict, score: Math.round(score * 100) / 100, checks };
}
