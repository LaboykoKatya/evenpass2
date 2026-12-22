import BenefitRequest from '../models/BenefitRequest.js';
import { recognizeText } from './ocr.js';
import { evaluateDocument } from './docCheck.js';
import { decideBenefit } from './benefits.js';

export const AI_REJECT_REASON =
  'ШІ не розпізнав документ на фото. Сфотографуйте його рівно, при доброму світлі, щоб він займав увесь кадр. Повторну заявку розгляне адміністратор';

// Автоматична перевірка щойно поданої заявки.
// Заявка вже збережена зі статусом pending, тому за будь-якої помилки її просто розгляне адміністратор.
// Повний номер документа потрібен лише для звіряння і в базу не записується.
export async function reviewWithAi(requestId, docNumber) {
  const request = await BenefitRequest.findById(requestId).select('+doc.data').populate('user', 'name');
  if (!request) return null;

  let aiCheck;
  try {
    const { text, confidence } = await recognizeText(request.doc.data);
    const usedByOther = await BenefitRequest.exists({
      user: { $ne: request.user._id }, category: request.category, status: 'approved',
      docTail: request.docTail, fullName: request.fullName,
    }).collation({ locale: 'uk', strength: 2 });
    aiCheck = evaluateDocument({
      category: request.category, fullName: request.fullName, docNumber,
      accountName: request.user.name, usedByOther: Boolean(usedByOther), text, confidence,
    });
  } catch (err) {
    console.error('ШІ-перевірка документа не вдалася:', err.message);
    aiCheck = { verdict: 'error', checks: [] };
  }

  // Якщо ШІ вже відхиляв попередню заявку, наступну розглядає людина
  if (aiCheck.verdict === 'rejected') {
    const previous = await BenefitRequest.findOne({ user: request.user._id, category: request.category, _id: { $ne: request._id } })
      .sort({ createdAt: -1 });
    if (previous?.status === 'rejected' && previous.reviewedByAi) aiCheck.verdict = 'review';
  }

  if (aiCheck.verdict === 'approved') await decideBenefit(request, { status: 'approved', aiCheck });
  else if (aiCheck.verdict === 'rejected') await decideBenefit(request, { status: 'rejected', reason: AI_REJECT_REASON, aiCheck });
  else await BenefitRequest.updateOne({ _id: request._id, status: 'pending' }, { $set: { aiCheck } });
  return BenefitRequest.findById(request._id);
}
