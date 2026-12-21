"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, tokens, type Role, type User } from "./api";
import type { Locale } from "./i18n";

export interface RegisterData {
  email: string;
  full_name: string;
  password: string;
  locale: Locale;
  account_type?: Extract<Role, "student" | "researcher" | "lecturer">;
}

export type ProfileUpdate = Partial<
  Pick<User, "full_name" | "email" | "locale" | "phone" | "organization" | "research_interests" | "bio">
> & { role?: Role; current_password?: string };

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (data: RegisterData) => Promise<void>;
  /** PATCH /me and keep the signed-in user in sync everywhere. */
  updateProfile: (data: ProfileUpdate) => Promise<User>;
  /** Reload GET /me (e.g. after choosing a plan). */
  refresh: () => Promise<User>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Not signed in: nothing to fetch, but still resolve asynchronously like the signed-in path.
    const load = tokens.access || tokens.refresh ? api<User>("/me").then(setUser) : Promise.resolve();
    load.catch(() => tokens.clear()).finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const t = await api<{ access: string; refresh: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: email.toLowerCase(), password }),
    });
    tokens.set(t.access, t.refresh);
    const me = await api<User>("/me");
    setUser(me);
    return me;
  }, []);

  const register = useCallback(
    async (data: RegisterData) => {
      const res = await api<{ user: User; access: string; refresh: string }>("/auth/register", {
        method: "POST",
        body: JSON.stringify(data),
      });
      tokens.set(res.access, res.refresh);
      setUser(res.user);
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

  const logout = useCallback(() => {
    // Xir session-ka backend-ka (token-yadu mar dambe ma shaqeeyaan); khaladku ma joojiyo logout-ka.
    if (tokens.access) api("/auth/logout", { method: "POST" }, false).catch(() => {});
    tokens.clear();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, updateProfile, refresh, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
