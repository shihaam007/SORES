import type { Metadata } from "next";
import { Inter, Newsreader, Plus_Jakarta_Sans, Noto_Naskh_Arabic, Noto_Sans_Arabic } from "next/font/google";
import { cookies } from "next/headers";
import { VisitTracker } from "@/components/analytics/VisitTracker";
import { AuthProvider } from "@/lib/auth";
import { DEFAULT_LOCALE, LOCALE_COOKIE, MESSAGES, dirOf, isLocale, type Locale } from "@/lib/i18n";
import { LocaleProvider } from "@/lib/locale";
import "./globals.css";

// This layout reads the language cookie so the first HTML is already in the right
// language and direction. That makes it per-request, so it opts out of instant validation.
export const instant = false;

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"], weight: ["500", "600", "700", "800"] });
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
});
const notoArabic = Noto_Sans_Arabic({ variable: "--font-arabic", subsets: ["arabic"] });
const notoNaskh = Noto_Naskh_Arabic({ variable: "--font-arabic-serif", subsets: ["arabic"] });

async function getLocale(): Promise<Locale> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

export async function generateMetadata(): Promise<Metadata> {
  const { meta } = MESSAGES[await getLocale()];
  return { title: meta.title, description: meta.description };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  return (
    <html
      lang={locale}
      dir={dirOf(locale)}
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${jakarta.variable} ${newsreader.variable} ${notoArabic.variable} ${notoNaskh.variable} h-full antialiased`}
    >
      {/* Browser extensions add attributes to <body>; that is not a hydration bug. */}
      <body className="min-h-full font-sans" suppressHydrationWarning>
        <LocaleProvider initialLocale={locale}>
          <AuthProvider>
            <VisitTracker />
            {children}
          </AuthProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
