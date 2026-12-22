import { OAuth2Client } from 'google-auth-library';
import config from '../config/index.js';
import { HttpError } from '../utils/http.js';

const client = new OAuth2Client();

// Перевірка ID-токена, який браузер отримав від Google.
// Бібліотека звіряє підпис з відкритими ключами Google, отримувача (aud), видавця (iss) і строк дії (exp).
export async function verifyGoogleToken(credential) {
  if (!config.googleClientId) throw new HttpError(503, 'Вхід через Google не налаштовано');
  let payload;
  try {
    payload = (await client.verifyIdToken({ idToken: credential, audience: config.googleClientId })).getPayload();
  } catch {
    throw new HttpError(401, 'Не вдалося підтвердити вхід через Google. Спробуйте ще раз');
  }
  if (!payload.email || !payload.email_verified) throw new HttpError(401, 'E-mail у вашому акаунті Google не підтверджено');
  const email = payload.email.toLowerCase();
  const name = (payload.name || '').trim();
  return { googleId: payload.sub, email, name: (name.length >= 2 ? name : email.split('@')[0]).slice(0, 80) };
}
