"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { serviceOf, trackVisit } from "@/lib/analytics-api";
import { useAuth } from "@/lib/auth";

/** Website analytics: notes (account, service, day) when a signed-in user opens a service page. Renders nothing. */
export function VisitTracker() {
  const pathname = usePathname();
  const { user } = useAuth();
  const userId = user && user.role !== "super_admin" ? user.id : null;

  useEffect(() => {
    if (!userId || !pathname) return;
    const service = serviceOf(pathname);
    if (service) trackVisit(userId, service);
  }, [userId, pathname]);

  return null;
}
