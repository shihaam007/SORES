"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, tokens, type User } from "./api";
import type { Locale } from "./i18n";

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (data: { email: string; full_name: string; password: string; locale: Locale }) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // No saved session: nothing to fetch. setLoading always runs async (react-hooks/set-state-in-effect).
    const session = tokens.access || tokens.refresh ? api<User>("/me").then(setUser) : Promise.resolve();
    session.catch(() => tokens.clear()).finally(() => setLoading(false));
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
    async (data: { email: string; full_name: string; password: string; locale: Locale }) => {
      const res = await api<{ user: User; access: string; refresh: string }>("/auth/register", {
        method: "POST",
        body: JSON.stringify(data),
      });
      tokens.set(res.access, res.refresh);
      setUser(res.user);
    },
    [],
  );

  const logout = useCallback(() => {
    // Xir session-ka backend-ka (token-yadu mar dambe ma shaqeeyaan); khaladku ma joojiyo logout-ka.
    if (tokens.access) api("/auth/logout", { method: "POST" }, false).catch(() => {});
    tokens.clear();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
