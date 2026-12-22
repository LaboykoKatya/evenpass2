import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';

const GSI_URL = 'https://accounts.google.com/gsi/client';
let gsiPromise;

// Скрипт Google підвантажується лише на сторінках входу й лише один раз
function loadGsi() {
  gsiPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GSI_URL;
    s.async = true;
    s.onload = () => resolve(window.google.accounts.id);
    s.onerror = () => { gsiPromise = undefined; s.remove(); reject(new Error('Не вдалося завантажити вхід через Google')); };
    document.head.append(s);
  });
  return gsiPromise;
}

// Кнопка «Увійти через Google». onCredential отримує ID-токен, який перевіряє сервер.
// Якщо GOOGLE_CLIENT_ID на сервері не задано, кнопка не показується.
export default function GoogleButton({ onCredential, text = 'signin_with' }) {
  const box = useRef(null);
  const handler = useRef(onCredential);
  const [state, setState] = useState('loading'); // loading | ready | off | error
  useEffect(() => { handler.current = onCredential; });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { googleClientId } = await api('/auth/config');
        if (cancelled) return;
        if (!googleClientId) { setState('off'); return; }
        const gsi = await loadGsi();
        if (cancelled) return;
        gsi.initialize({ client_id: googleClientId, callback: (r) => handler.current(r.credential) });
        gsi.renderButton(box.current, {
          theme: 'filled_black', size: 'large', shape: 'pill', locale: 'uk', text,
          width: Math.min(box.current.offsetWidth || 320, 400),
        });
        setState('ready');
      } catch {
        if (!cancelled) setState('error');
      }
    })();
    return () => { cancelled = true; };
  }, [text]);

  if (state === 'off') return null;
  return (
    <div className="mb-5">
      <div ref={box} className="flex min-h-11 w-full justify-center" style={{ colorScheme: 'light' }} />
      {state === 'error' && <p className="text-center text-sm text-muted">Вхід через Google зараз недоступний. Скористайтеся e-mail і паролем.</p>}
      <p className="mt-5 flex items-center gap-3 text-xs text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">або через e-mail</p>
    </div>
  );
}
