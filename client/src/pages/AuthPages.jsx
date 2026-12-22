import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Field from '../components/Field';
import Button from '../components/Button';
import AuthScene from '../components/AuthScene';
import GoogleButton from '../components/GoogleButton';

const HOME = { organizer: '/organizer', controller: '/scanner', admin: '/admin' };

function AuthShell({ title, subtitle, children, footer, word }) {
  return (
    <div className="mx-auto grid max-w-5xl overflow-hidden rounded-[36px] bg-card ring-1 ring-line md:grid-cols-2">
      <AuthScene word={word} title="Ваш квиток — у телефоні"
        text="Обирайте місця на схемі залу, оплачуйте за хвилину й проходьте на вході за QR-кодом." />
      <div className="flex flex-col justify-center p-6 sm:p-10">
        <h1 className="text-4xl font-semibold">{title}</h1>
        <p className="mt-1 mb-6 text-muted">{subtitle}</p>
        {children}
        <p className="mt-6 text-sm text-muted">{footer}</p>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Сторінка реєстрації передає сюди токен Google, якщо акаунт з такою адресою вже є
  const [form, setForm] = useState({ email: location.state?.link?.email || '', password: '' });
  const [link, setLink] = useState(location.state?.link || null); // { credential, email } — чекаємо на пароль, щоб під'єднати Google
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function signIn(action, credential) {
    setBusy(true);
    setError(null);
    try {
      const user = await action();
      navigate(location.state?.from || HOME[user.role] || '/', { replace: true });
    } catch (err) {
      if (credential && err.details?.needPassword) {
        setLink({ credential, email: err.details.email });
        setForm({ email: err.details.email, password: '' });
      } else setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const viaGoogle = (credential) => signIn(() => loginWithGoogle({ credential }), credential);

  function submit(e) {
    e.preventDefault();
    signIn(() => (link ? loginWithGoogle({ credential: link.credential, password: form.password }) : login(form.email, form.password)));
  }

  return (
    <AuthShell word="ВХІД" title="Вхід" subtitle="Увійдіть, щоб купувати квитки і бачити свої замовлення"
      footer={<>Немає акаунта? <Link to="/register" className="font-semibold text-ink underline">Зареєструйтеся</Link></>}>
      {link ? (
        <p className="mb-4 rounded-2xl bg-white/[0.05] px-4 py-3 text-sm text-ink-soft" role="status">
          Акаунт <b>{link.email}</b> уже існує. Введіть його пароль один раз, щоб під'єднати Google.{' '}
          <button type="button" className="underline" onClick={() => { setLink(null); setError(null); }}>Скасувати</button>
        </p>
      ) : <GoogleButton onCredential={viaGoogle} />}
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="E-mail" type="email" autoComplete="email" required disabled={Boolean(link)} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Field label="Пароль" type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <Button type="submit" size="lg" loading={busy}>{link ? 'Під’єднати Google' : 'Увійти'}</Button>
      </form>
      <details className="mt-6 rounded-2xl bg-paper p-4 text-sm">
        <summary className="cursor-pointer font-semibold">Демо-акаунти</summary>
        <ul className="mt-2 flex flex-col gap-1 text-muted">
          {[['buyer@eventpass.ua', 'покупець'], ['organizer@eventpass.ua', 'організатор'], ['controller@eventpass.ua', 'контролер'], ['admin@eventpass.ua', 'адміністратор']].map(([email, role]) => (
            <li key={email}>
              <button type="button" className="underline hover:text-ink" onClick={() => setForm({ email, password: 'eventpass123' })}>{email}</button> — {role}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-muted">Пароль для всіх: eventpass123</p>
      </details>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', city: '', role: 'buyer' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    if (form.password.length < 6) return setError('Пароль має містити щонайменше 6 символів');
    setBusy(true);
    setError(null);
    try {
      const user = await register(form);
      navigate(user.role === 'organizer' ? '/organizer' : '/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function viaGoogle(credential) {
    setBusy(true);
    setError(null);
    try {
      const user = await loginWithGoogle({ credential, role: form.role });
      navigate(HOME[user.role] || '/', { replace: true });
    } catch (err) {
      if (err.details?.needPassword) navigate('/login', { state: { link: { credential, email: err.details.email } } });
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell word="ПРИВІТ" title="Реєстрація" subtitle="Акаунт потрібен, щоб зберігати квитки та історію замовлень"
      footer={<>Уже маєте акаунт? <Link to="/login" className="font-semibold text-ink underline">Увійдіть</Link></>}>
      <fieldset className="mb-5 flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-semibold">Я хочу</legend>
        {[['buyer', 'купувати квитки'], ['organizer', 'продавати квитки на свої події']].map(([v, l]) => (
          <label key={v} className="flex items-center gap-2 text-[15px]">
            <input type="radio" name="role" value={v} checked={form.role === v} onChange={set('role')} className="size-4 accent-ink" />{l}
          </label>
        ))}
      </fieldset>
      <GoogleButton text="signup_with" onCredential={viaGoogle} />
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Ім'я" autoComplete="name" required value={form.name} onChange={set('name')} />
        <Field label="E-mail" type="email" autoComplete="email" required value={form.email} onChange={set('email')} />
        <Field label="Пароль" type="password" autoComplete="new-password" hint="Щонайменше 6 символів" required value={form.password} onChange={set('password')} />
        <Field label="Місто" hint="Покажемо події поблизу" value={form.city} onChange={set('city')} />
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <Button type="submit" size="lg" loading={busy}>Створити акаунт</Button>
      </form>
    </AuthShell>
  );
}
