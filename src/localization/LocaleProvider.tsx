import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { PropsWithChildren } from "react";
import { useGymData } from "@/data/GymDataProvider";
import {
  translateDashboardMessage,
  type DashboardMessageKey,
  type Locale,
  type MessageValues,
} from "@/localization/dashboardMessages";

interface LocaleContextValue {
  locale: Locale;
  direction: "rtl" | "ltr";
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  t: (key: DashboardMessageKey, values?: MessageValues) => string;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: PropsWithChildren) {
  const { data, updateSettings, isDataReady } = useGymData();
  const [locale, setLocaleState] = useState<Locale>(data.settings.locale);
  const setLocale = useCallback(
    (nextLocale: Locale) => {
      setLocaleState(nextLocale);
      updateSettings({
        ...data.settings,
        locale: nextLocale,
        direction: nextLocale === "ar" ? "rtl" : "ltr",
        numberingSystem: "latn",
      });
    },
    [data.settings, updateSettings],
  );
  const toggleLocale = useCallback(
    () => setLocale(locale === "ar" ? "en" : "ar"),
    [locale, setLocale],
  );
  useEffect(() => {
    if (isDataReady) {
      setLocaleState(data.settings.locale);
    }
  }, [data.settings.locale, isDataReady]);
  const t = useCallback(
    (key: DashboardMessageKey, values?: MessageValues) =>
      translateDashboardMessage(locale, key, values),
    [locale],
  );
  const direction: "rtl" | "ltr" = locale === "ar" ? "rtl" : "ltr";
  const value = useMemo(
    () => ({
      locale,
      direction,
      setLocale,
      toggleLocale,
      t,
    }),
    [direction, locale, setLocale, t, toggleLocale],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error("useLocale must be used within LocaleProvider.");
  }
  return context;
}
