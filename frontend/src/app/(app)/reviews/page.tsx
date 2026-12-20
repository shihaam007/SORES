"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ReviewBoard } from "@/components/research/ReviewBoard";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";
import { canReview } from "@/lib/research-api";
import { RS_TEXT } from "@/lib/rs-text";

/** Supervisors and university admins review publication requests here (super admins use /admin/research). */
export default function ReviewsPage() {
  const { user } = useAuth();
  const { locale } = useLocale();
  const router = useRouter();
  const r = RS_TEXT[locale].reviews;
  const allowed = canReview(user?.permissions);

  useEffect(() => {
    if (user && !allowed) router.replace("/dashboard");
  }, [user, allowed, router]);

  if (!allowed) return null;
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-tight">{r.title}</h1>
      <p className="mt-2 text-muted">{r.subtitle}</p>
      <div className="mt-8">
        <ReviewBoard />
      </div>
    </div>
  );
}
