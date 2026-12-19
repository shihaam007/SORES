import type { Metadata } from "next";
import { Inter, Poppins } from "next/font/google";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  title: "SORES — Somali Researchers",
  description:
    "Madal AI ah oo caawisa cilmi-baarayaasha Soomaaliyeed: papers, foomam, falanqayn iyo repository.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="so" className={`${inter.variable} ${poppins.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
