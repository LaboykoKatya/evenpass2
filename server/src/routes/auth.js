import { Router } from 'express';
import User from '../models/User.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { verifyGoogleToken } from '../services/google.js';
import config from '../config/index.js';

const router = Router();

// POST /api/auth/register — реєстрація покупця або організатора
router.post(
  '/register',
  validateBody({
    name: { required: true, type: 'string', min: 2, max: 80, label: "Ім'я" },
    email: { required: true, type: 'email', label: 'E-mail' },
    password: { required: true, type: 'string', min: 6, max: 100, label: 'Пароль' },
    role: { type: 'string', oneOf: ['buyer', 'organizer'], label: 'Роль' },
    city: { type: 'string', max: 60, label: 'Місто' },
  }),
  asyncHandler(async (req, res) => {
    const { name, email, password, role = 'buyer', city = '' } = req.body;
    if (await User.exists({ email: email.toLowerCase() })) throw new HttpError(409, 'Користувач з таким e-mail уже існує');
    const user = await User.create({ name, email, role, city, passwordHash: await User.hashPassword(password) });
    res.status(201).json({ token: signToken(user), user: user.toPublic() });
  })
);

// POST /api/auth/login
router.post(
  '/login',
  validateBody({ email: { required: true, type: 'email' }, password: { required: true, type: 'string' } }),
  asyncHandler(async (req, res) => {
    const user = await User.findOne({ email: req.body.email.toLowerCase() }).select('+passwordHash');
    if (!user || !(await user.checkPassword(req.body.password))) throw new HttpError(401, 'Невірний e-mail або пароль');
    if (user.isBlocked) throw new HttpError(403, 'Акаунт заблоковано адміністратором');
    res.json({ token: signToken(user), user: user.toPublic() });
  })
);

// GET /api/auth/config — публічні налаштування входу (Client ID не є секретом)
router.get('/config', (req, res) => res.json({ googleClientId: config.googleClientId }));

// POST /api/auth/google { credential, role?, password? } — вхід або реєстрація через Google
router.post(
  '/google',
  validateBody({
    credential: { required: true, type: 'string', max: 5000, label: 'Токен Google' },
    role: { type: 'string', oneOf: ['buyer', 'organizer'], label: 'Роль' },
    password: { type: 'string', max: 100, label: 'Пароль' },
  }),
  asyncHandler(async (req, res) => {
    const { credential, role = 'buyer', password } = req.body;
    const { googleId, email, name } = await verifyGoogleToken(credential);

    let user = await User.findOne({ googleId });
    if (!user) {
      user = await User.findOne({ email }).select('+passwordHash');
      if (user) {
        // E-mail під час звичайної реєстрації не підтверджується, тому перед з'єднанням акаунтів
        // просимо пароль: інакше чужий акаунт із цією адресою отримав би доступ до покупок власника
        if (!password) throw new HttpError(409, 'Акаунт з цим e-mail уже існує. Введіть його пароль один раз, щоб під’єднати Google', { needPassword: true, email });
        if (user.googleId || !(await user.checkPassword(password))) throw new HttpError(401, 'Невірний пароль');
        user.googleId = googleId;
        await user.save();
      } else {
        try {
          user = await User.create({ name, email, role, googleId });
        } catch (err) {
          if (err.code === 11000) throw new HttpError(409, 'Акаунт щойно створено. Спробуйте увійти ще раз');
          throw err;
        }
      }
    }
    if (user.isBlocked) throw new HttpError(403, 'Акаунт заблоковано адміністратором');
    res.json({ token: signToken(user), user: user.toPublic() });
  })
);

// GET /api/auth/me — поточний користувач за токеном
router.get('/me', requireAuth, (req, res) => res.json({ user: req.user.toPublic() }));

// PATCH /api/auth/me — оновлення профілю
router.patch(
  '/me',
  requireAuth,
  validateBody({ name: { type: 'string', min: 2, max: 80 }, city: { type: 'string', max: 60 } }),
  asyncHandler(async (req, res) => {
    if (req.body.name) req.user.name = req.body.name;
    if (req.body.city !== undefined) req.user.city = req.body.city;
    await req.user.save();
    res.json({ user: req.user.toPublic() });
  })
);

export default router;
