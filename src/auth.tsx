import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, ApiError } from './api';
import { getToken, setToken } from './session';
import type { User } from './types';

// Sign-in through the CheckfireGames API: one email carries a 6-digit
// code and a link. The player types the code here (requestCode, then
// verifyCode), or opens the link, which lands on this site as
// `#auth=<token>` and is redeemed on load. Either way the API returns a
// JWT, kept on the device (src/session.ts).

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  /** Sends the sign-in email. displayName is claimed for a new account if it is free. */
  requestCode: (email: string, displayName?: string) => Promise<void>;
  verifyCode: (email: string, code: string) => Promise<User>;
  logout: () => void;
  refresh: () => Promise<User | null>;
  setUser: (user: User | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// `#auth=<token>` from the sign-in email's link, once, then removed from
// the address bar.
function takeLinkToken(): string | null {
  const match = window.location.hash.match(/^#auth=([A-Za-z0-9_-]+)/);
  if (!match) return null;
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return match[1];
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return null;
    }
    try {
      const me = await api.me();
      setUser(me);
      return me;
    } catch (error) {
      // An expired or revoked session: sign out quietly.
      if (error instanceof ApiError && error.status === 401) setToken(null);
      else console.error(error);
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const linkToken = takeLinkToken();
    if (!linkToken) {
      void refresh();
      return;
    }
    api
      .verifyLink(linkToken)
      .then((result) => setToken(result.token))
      .catch(() => undefined) // a used or expired link: fall back to the stored session
      .finally(() => void refresh());
  }, [refresh]);

  const requestCode = useCallback(async (email: string, displayName?: string) => {
    await api.requestSignIn(email.trim(), displayName?.trim() || undefined);
  }, []);

  const verifyCode = useCallback(async (email: string, code: string) => {
    const result = await api.verifyCode(email.trim(), code.trim());
    setToken(result.token);
    const me = await api.me();
    setUser(me);
    return me;
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, requestCode, verifyCode, logout, refresh, setUser }),
    [user, loading, requestCode, verifyCode, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
