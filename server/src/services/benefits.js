import BenefitRequest from '../models/BenefitRequest.js';

// Алгоритм перевірки права на пільгу.
//
// 1. Покупець подає заявку: категорія, ПІБ як у документі, останні 4 символи номера, фото документа.
// 2. ШІ розпізнає текст на фото і звіряє його із заявкою (aiReview.js) → «підтверджено», «відхилено»
//    або передає заявку адміністратору, якщо є сумнів.
//    Фото документа після рішення видаляється (мінімізація персональних даних).
// 3. Підтвердження діє обмежений час (студентський квиток продовжують щороку,
//    пенсійне посвідчення — безстрокове, але дані перевіряються раз на 3 роки).
// 4. Пільговий тариф можна обрати лише з чинним підтвердженням; сервер перевіряє це двічі —
//    під час вибору тарифу і під час оплати (на випадок, якщо підтвердження за цей час скасували).
// 5. На вході контролер бачить ПІБ і останні цифри документа, підтвердженого онлайн, і звіряє їх.

export const VALID_MONTHS = { student: 12, pensioner: 36, military: 12 };

export function computeValidUntil(category, from = new Date()) {
  const d = new Date(from);
  d.setMonth(d.getMonth() + (VALID_MONTHS[category] ?? 12));
  return d;
}

export function isBenefitActive(req, now = new Date()) {
  return Boolean(req && req.status === 'approved' && req.validUntil && new Date(req.validUntil) > now);
}

// Записує рішення ШІ (без admin) або адміністратора. Повертає false, якщо заявку вже розглянув хтось інший:
// умова на поточний статус не дає розглянути її двічі. Фото документа видаляється одразу після рішення.
export async function decideBenefit(request, { status, reason = '', admin = null, aiCheck }) {
  const now = new Date();
  const { modifiedCount } = await BenefitRequest.updateOne(
    { _id: request._id, status: status === 'revoked' ? 'approved' : 'pending' },
    {
      $set: {
        status, reason, reviewedAt: now, reviewedBy: admin, reviewedByAi: !admin,
        ...(status === 'approved' && { validUntil: computeValidUntil(request.category, now) }),
        ...(aiCheck && { aiCheck }),
      },
      $unset: { doc: 1 },
    }
  );
  if (modifiedCount !== 1) return false;
  if (status === 'approved') {
    // Попереднє підтвердження тієї ж пільги замінюється новим
    await BenefitRequest.updateMany(
      { _id: { $ne: request._id }, user: request.user, category: request.category, status: 'approved' },
      { $set: { status: 'revoked', reason: 'Замінено новим підтвердженням' } }
    );
  }
  return true;
}

// Чинні підтверджені пільги користувача: { student: заявка, ... }
export async function activeBenefits(userId) {
  const list = await BenefitRequest.find({ user: userId, status: 'approved', validUntil: { $gt: new Date() } })
    .sort({ reviewedAt: -1 }).lean();
  const map = {};
  for (const r of list) if (!map[r.category]) map[r.category] = r;
  return map;
}

// Перевірка формату «останніх 4 символів» номера документа (цифри або літери)
export function normalizeDocTail(value) {
  const tail = String(value ?? '').toUpperCase().replace(/[^0-9A-ZА-ЯІЇЄҐ]/g, '').slice(-4);
  return tail.length === 4 ? tail : null;
}
