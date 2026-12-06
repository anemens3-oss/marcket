import { auth } from './firebase.ts';

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData?: string;
        initDataUnsafe?: {
          user?: {
            id: number;
            first_name: string;
            last_name?: string;
            username?: string;
          };
        };
        ready?: () => void;
        expand?: () => void;
        openInvoice?: (url: string, callback?: (status: string) => void) => void;
      };
    };
  }
}

let inMemoryIdToken: string | null = null;
const inMemoryPreviewSessionId = `mx_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;

export function setAuthTokenInMemory(token: string | null) {
  inMemoryIdToken = token;
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  // Attach Telegram Mini App cryptographically signed initData if running inside Telegram
  const tgInitData = window.Telegram?.WebApp?.initData;
  if (tgInitData && tgInitData.trim()) {
    headers.set('X-Telegram-Init-Data', tgInitData.trim());
  }

  // Attach Firebase ID Token held in memory (or fresh from currentUser)
  if (auth.currentUser) {
    try {
      inMemoryIdToken = await auth.currentUser.getIdToken();
    } catch {
      // fallback to existing inMemoryIdToken
    }
  }
  if (inMemoryIdToken) {
    headers.set('Authorization', `Bearer ${inMemoryIdToken}`);
  } else {
    // Provide seamless in-memory preview session so creating listings works immediately on first visit
    headers.set('X-MarketX-Session', inMemoryPreviewSessionId);
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Ошибка запроса (${response.status})`);
  }
  return data as T;
}
