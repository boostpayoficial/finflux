/**
 * Strict API client:
 * - Always sends HttpOnly session cookie (credentials: 'include')
 * - Never caches API responses (cache: 'no-store')
 * - Never stores user financial data in localStorage/sessionStorage
 */
export async function apiRequest(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });

  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!response.ok) {
    const err = new Error(data?.error || `Erro na requisição (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export function clearUserBrowserState() {
  // Remove any accidental non-model keys from sessionStorage/localStorage
  try {
    sessionStorage.clear();
  } catch {}
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && !k.startsWith('finflux_ai_') && !k.startsWith('finflux_notif_')) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {}
}
