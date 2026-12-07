"use client";

import { lazy, Suspense } from "react";
const Charts = lazy(() => import("./DashboardCharts"));

export default function LazyDashboardCharts(props) {
  return <Suspense fallback={<div className="min-h-64 animate-pulse rounded-lg bg-slate-100" role="status" aria-label="Loading charts" />}>
    <Charts {...props} />
  </Suspense>;
}
