const TOKEN_KEY = 'krikbuzz.token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) =>
  token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY);

export async function api(path, { method = 'GET', body } = {}) {
  const token = getToken();
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the server. Check your connection.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data.error ?? 'Something went wrong'), { status: res.status });
  }
  return data;
}

/** Fetches the score and scorecard together, so the copies saved for offline use match each other. */
export async function loadScorecard(matchId) {
  const [card] = await Promise.all([api(`/matches/${matchId}/scorecard`), api('/matches')]);
  return card;
}
