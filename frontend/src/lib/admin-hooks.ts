"use client";

// React hooks for the Super Admin API (lib/admin-api.ts + lib/admin-org-api.ts).
// Each returns { data, error, loading, reload } from useApiQuery.

import {
  fetchActivities,
  fetchOverview,
  fetchUsers,
  type ActivityQuery,
  type UserQuery,
} from "./admin-api";
import { billingApi, institutionsApi } from "./admin-org-api";
import { useApiQuery } from "./use-api";

/** Debounce only while the user is typing a search term. */
const SEARCH_DELAY = 250;

type ListParams = Parameters<typeof institutionsApi.list>[0];

/** Dashboard stats: totals, pending approvals, signups, recent activities. */
export function useOverview() {
  return useApiQuery("admin/overview", fetchOverview);
}

/** Paginated user list with search / role / status / date filters. */
export function useAdminUsers(q: UserQuery) {
  return useApiQuery(`admin/users?${JSON.stringify(q)}`, () => fetchUsers(q), {
    delay: q.search.trim() ? SEARCH_DELAY : 0,
  });
}

/** Paginated audit log. */
export function useActivities(q: ActivityQuery) {
  return useApiQuery(`admin/activities?${JSON.stringify(q)}`, () => fetchActivities(q), {
    delay: q.search.trim() ? SEARCH_DELAY : 0,
  });
}

/** Paginated institutions; params go straight to the query string (search, status, page, …). */
export function useInstitutions(params: ListParams) {
  const search = typeof params.search === "string" ? params.search.trim() : "";
  return useApiQuery(`admin/institutions?${JSON.stringify(params)}`, () => institutionsApi.list(params), {
    delay: search ? SEARCH_DELAY : 0,
  });
}

/** All plans (up to 100), for plan pickers and the plans table. */
export function usePlans(params: ListParams = {}) {
  return useApiQuery(`admin/plans?${JSON.stringify(params)}`, () => billingApi.plans(params));
}

/** Billing totals for the subscriptions page. */
export function useBillingSummary() {
  return useApiQuery("admin/billing/summary", billingApi.summary);
}
