/** Вход через Pollinations: OAuth 2.0 с PKCE, без сервера и без секрета приложения. */
const AUTHORIZE_URL = "https://enter.pollinations.ai/authorize";
const TOKEN_URL = "https://enter.pollinations.ai/api/oauth/token";
const PENDING = "augen-oauth";
const KEY = "augen-key";

/** Ключ живёт в sessionStorage: до закрытия вкладки, так советует Pollinations. */
export function loadKey() {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function storeKey(key: string) {
  try {
    if (key) sessionStorage.setItem(KEY, key);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* ключ останется в памяти */
  }
}

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomToken() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

const redirectUri = () => `${window.location.origin}/account`;

export async function connect() {
  const verifier = randomToken();
  const state = randomToken();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  sessionStorage.setItem(PENDING, JSON.stringify({ verifier, state }));
  const query = new URLSearchParams({
    response_type: "code",
    redirect_uri: redirectUri(),
    models: "image",
    state,
    code_challenge: base64url(new Uint8Array(digest)),
    code_challenge_method: "S256",
  });
  window.location.assign(`${AUTHORIZE_URL}?${query}`);
}

/** Меняет код из адреса на ключ. null — это не возврат после входа. */
export async function finishConnect(search: string): Promise<string | null> {
  const query = new URLSearchParams(search);
  const code = query.get("code");
  const raw = sessionStorage.getItem(PENDING);
  if (!raw || (!code && !query.has("error"))) return null;
  // Код одноразовый, поэтому попытка тоже одна.
  sessionStorage.removeItem(PENDING);
  const pending = JSON.parse(raw) as { verifier: string; state: string };
  if (!code || query.get("state") !== pending.state) throw new Error("oauth");
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(),
      code_verifier: pending.verifier,
    }),
  });
  const body = (await response.json()) as { access_token?: string };
  if (!response.ok || !body.access_token) throw new Error("oauth");
  return body.access_token;
}
