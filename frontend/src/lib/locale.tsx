"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { setRequestLocale } from "./api";
import { LOCALE_COOKIE, MESSAGES, dirOf, type Locale, type Messages } from "./i18n";

interface LocaleState {
  locale: Locale;
  t: Messages;
  setLocale: (locale: Locale) => void;
}

const LocaleContext = createContext<LocaleState | null>(null);

export function LocaleProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: React.ReactNode;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  // Set during render, not in an effect: child effects (e.g. AuthProvider's /me call)
  // run before this component's effects, and must already send the right language.
  setRequestLocale(locale);

  const setLocale = useCallback((next: Locale) => {
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = next;
    document.documentElement.dir = dirOf(next);
    setLocaleState(next);
  }, []);

  return (
    <LocaleContext.Provider value={{ locale, t: MESSAGES[locale], setLocale }}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useLocale must be used inside LocaleProvider");
  return ctx;
}
