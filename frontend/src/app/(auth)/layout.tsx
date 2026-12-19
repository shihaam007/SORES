import { Logo } from "@/components/Logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-navy p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Logo dark />
        <div className="pointer-events-none absolute -right-24 top-16 size-96 rounded-full bg-iris" />
        <div className="pointer-events-none absolute right-48 top-72 size-44 rounded-full bg-teal" />
        <div className="pointer-events-none absolute right-24 top-[26rem] size-16 rounded-full bg-gold" />
        <div className="relative max-w-md">
          <h2 className="font-display text-3xl font-bold leading-tight">
            Su&apos;aal → papers → foom → xog → falanqayn → daabacaad.
          </h2>
          <p className="mt-3 text-white/70">Dhammaan hal meel. Cilmi-baaris fudud, xog sax ah, aqoon la wadaago.</p>
        </div>
      </aside>
      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
