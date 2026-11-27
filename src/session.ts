// The API session: a JWT from sign-in (30 days), kept on the device.
// The API has no cookie session, so the token is sent as
// Authorization: Bearer on every call.

const KEY = 'bugswarm.session';

export function getToken(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(KEY, token);
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage blocked (private mode): the session lasts for this page only.
  }
}
