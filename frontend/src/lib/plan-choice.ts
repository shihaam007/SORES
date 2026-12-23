import type { Interval } from "@/lib/admin-org-api";
import type { PlanTier } from "@/lib/billing-api";

/** A plan picked on /pricing before signing up, kept for this tab as "segment/period/key". */
export interface PlanChoice {
  segment: "academic" | "industry";
  period: Interval;
  key: PlanTier;
}

const KEY = "sores.planChoice";
const TIERS: PlanTier[] = ["free", "plus", "pro", "scale"];

export function readPlanChoice(): PlanChoice | null {
  let raw = "";
  try {
    raw = sessionStorage.getItem(KEY) ?? "";
  } catch {
    return null;
  }
  const [segment, period, key] = raw.split("/");
  if ((segment !== "academic" && segment !== "industry") || !TIERS.includes(key as PlanTier)) return null;
  return { segment, period: period === "month" ? "month" : "year", key: key as PlanTier };
}

export function clearPlanChoice() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {}
}

/** "pro" -> "Pro", for places that show the choice before the catalog has loaded. */
export const tierName = (key: PlanTier) => key.charAt(0).toUpperCase() + key.slice(1);
