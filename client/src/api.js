const TOKEN_KEY = 'bolproof_token';
const USER_KEY = 'bolproof_user';

export const session = {
  get token() { return localStorage.getItem(TOKEN_KEY); },
  get user() { try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch { return null; } },
  save(token, user) { localStorage.setItem(TOKEN_KEY, token); localStorage.setItem(USER_KEY, JSON.stringify(user)); },
  clear() { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); },
};

export class ApiError extends Error {
  constructor(message, { status = 0, offline = false } = {}) {
    super(message);
    this.status = status;
    this.offline = offline;
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Internet nahi hai / You are offline', { offline: true });
  }
  const data = await res.json().catch(() => null);
  if (!data && (res.status >= 500 || res.status === 404)) {
    throw new ApiError('Server nahi chal raha. Terminal mein "npm run dev" chalaiye aur error dekhiye. / The API server is not running — check the terminal.', { status: res.status });
  }
  if (res.status === 401 && session.token) {
    session.clear();
    window.dispatchEvent(new Event('bolproof:logout'));
  }
  if (!res.ok) throw new ApiError(data?.error || 'Kuch gadbad hui / Something went wrong', { status: res.status });
  return data;
}
