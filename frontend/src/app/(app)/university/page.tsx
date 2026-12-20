"use client";

import { useState } from "react";
import { RangePicker, UsageReport } from "@/components/reports/UsageReport";
import { lastDays, reportsApi, type DateRange } from "@/lib/reports-api";

export default function UniversityReportsPage() {
  const [range, setRange] = useState<DateRange>(() => lastDays(30));
  return (
    <>
      <div className="mb-8">
        <RangePicker value={range} onChange={setRange} />
      </div>
      <UsageReport range={range} load={reportsApi.myUniversity} />
    </>
  );
}
