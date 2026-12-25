"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ApiError, TOKEN_KEYS, api, tokens, type Role, type User } from "./api";
import type { Locale } from "./i18n";

/** Sign-up is email + password; the account starts on the Free plan (Upgrade -> /pricing -> checkout). */
export interface RegisterData {
  email: string;
  full_name?: string;
  password: string;
  locale: Locale;
  /** Optional WhatsApp number with country code; the server stores it as +<digits>. */
  phone?: string;
}

export type ProfileUpdate = Partial<
  Pick<User, "full_name" | "email" | "locale" | "phone" | "organization" | "research_interests" | "bio">
> & { role?: Role; current_password?: string };

/** Super Admin sign-in, step 2: the password was right and a code went to the admin's email. */
export interface LoginChallenge {
  otp_required: true;
  challenge: string;
  email_hint: string;
  expires_in: number;
  resend_in: number;
}

export function isLoginChallenge(r: User | LoginChallenge): r is LoginChallenge {
  return (r as LoginChallenge).otp_required === true;
}

interface AuthState {
  user: User | null;
  loading: boolean;
  /** Signs in, or (Super Admin) returns the email-code step to finish with verifyLoginCode. */
  login: (email: string, password: string) => Promise<User | LoginChallenge>;
  verifyLoginCode: (challenge: string, code: string) => Promise<User>;
  resendLoginCode: (challenge: string) => Promise<LoginChallenge>;
  /** Continue with Google: the access token from Google's account chooser -> signed in (a new email gets a Free account). */
  googleSignIn: (accessToken: string, locale?: Locale) => Promise<User>;
  register: (data: RegisterData) => Promise<User>;
  /** PATCH /me and keep the signed-in user in sync everywhere. */
  updateProfile: (data: ProfileUpdate) => Promise<User>;
  /** Reload GET /me (e.g. after choosing a plan). */
  refresh: () => Promise<User>;
  /** End the session everywhere; the app shell then goes to `next` (default: the landing page). */
  logout: (next?: string) => void;
}

// Where the app shell sends someone who just logged out on purpose (otherwise: /login).
let logoutTarget: string | null = null;
export function takeLogoutTarget() {
  const next = logoutTarget;
  logoutTarget = null;
  return next;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Not signed in: nothing to fetch, but still resolve asynchronously like the signed-in path.
    const load = tokens.access || tokens.refresh ? api<User>("/me").then(setUser) : Promise.resolve();
    // Sign out only when the server says the session is no longer valid; a 5xx or a network error
    // (e.g. the backend restarting) keeps the tokens so the next page load signs straight back in.
    load
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) tokens.clear();
      })
      .finally(() => setLoading(false));
  }, []);

  // Keep every tab on the same account. The tokens live in localStorage, shared by all tabs:
  // without this, a tab still showing account A would send account B's token after a switch.
  const userId = user?.id ?? null;
  useEffect(() => {
    const resync = () => {
      if (!tokens.access && !tokens.refresh) {
        setUser(null); // signed out elsewhere (or this page came back from the back/forward cache)
        return;
      }
      api<User>("/me")
        .then((me) => {
          // Another account signed in: start clean so nothing from the old account stays on screen.
          if (userId && me.id !== userId) window.location.reload();
          else setUser(me);
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status === 401) setUser(null);
        });
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || TOKEN_KEYS.includes(e.key)) resync();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) resync();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [userId]);

  const signInWith = useCallback(async (t: { access: string; refresh: string }) => {
    tokens.set(t.access, t.refresh);
    const me = await api<User>("/me");
    setUser(me);
    return me;
  }, []);

  const login = useCallback(
    async (email: string, password: string): Promise<User | LoginChallenge> => {
      const res = await api<{ access: string; refresh: string } | LoginChallenge>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: email.toLowerCase(), password }),
      });
      return "otp_required" in res ? res : signInWith(res);
    },
    [signInWith],
  );

  const verifyLoginCode = useCallback(
    async (challenge: string, code: string) => {
      const t = await api<{ access: string; refresh: string }>("/auth/login/verify", {
        method: "POST",
        body: JSON.stringify({ challenge, code }),
      });
      return signInWith(t);
    },
    [signInWith],
  );

  const googleSignIn = useCallback(
    async (accessToken: string, locale?: Locale) => {
      const t = await api<{ access: string; refresh: string }>("/auth/google", {
        method: "POST",
        body: JSON.stringify({ access_token: accessToken, locale }),
      });
      return signInWith(t);
    },
    [signInWith],
  );

  const resendLoginCode = useCallback(
    (challenge: string) =>
      api<LoginChallenge>("/auth/login/resend", { method: "POST", body: JSON.stringify({ challenge }) }),
    [],
  );

  const register = useCallback(
    async (data: RegisterData) => {
      const res = await api<{ user: User; access: string; refresh: string }>("/auth/register", {
        method: "POST",
        body: JSON.stringify(data),
      });
      tokens.set(res.access, res.refresh);
      setUser(res.user);
      return res.user;
    },
    [],
  );

  const updateProfile = useCallback(async (data: ProfileUpdate) => {
    const me = await api<User>("/me", { method: "PATCH", body: JSON.stringify(data) });
    setUser(me);
    return me;
  }, []);

  const refresh = useCallback(async () => {
    const me = await api<User>("/me");
    setUser(me);
    return me;
  }, []);

  const logout = useCallback((next = "/") => {
    logoutTarget = next;
    // Xir session-ka backend-ka (token-yadu mar dambe ma shaqeeyaan); khaladku ma joojiyo logout-ka.
    if (tokens.access) api("/auth/logout", { method: "POST" }, false).catch(() => {});
    tokens.clear();
    // Per-tab leftovers of this account (e.g. a question waiting for the AI chat).
    for (const key of Object.keys(sessionStorage)) if (key.startsWith("sores.")) sessionStorage.removeItem(key);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, verifyLoginCode, resendLoginCode, googleSignIn, register, updateProfile, refresh, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
