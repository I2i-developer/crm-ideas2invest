"use client";

import { useEffect, useState } from "react";
import { Bar } from "react-chartjs-2";
import { BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, Tooltip } from "chart.js";
import { RefreshCw } from "lucide-react";
import { authFetch } from "@/lib/authFetch";
import { istDate } from "@/lib/sales/rules";
import { validateSummaryRange } from "@/lib/sales/summaryRange";
import useChartInk from "@/lib/useChartInk";
import FormInput from "@/app/(dashboard)/admin/clients/components/FormInput";
import FormSelect from "@/app/(dashboard)/admin/clients/components/FormSelect";
import { formatDateDDMonYYYY } from "@/lib/dateFormat";
import styles from "./sales.module.css";

ChartJS.register(BarElement, CategoryScale, Legend, LinearScale, Tooltip);

function defaults() {
  const to = istDate();
  return { from: new Date(Date.parse(to) - 29 * 86400000).toISOString().slice(0, 10), to, source: "" };
}
function StatusTable({ title, entries }) {
  return <section className={styles.summaryBreakdown}>
    <h3>{title}</h3>
    {!entries.length ? <p className={styles.muted}>No matching records.</p> :
      <dl>{entries.map((row) => <div key={row.status}><dt>{row.status}</dt><dd>{Number(row.count).toLocaleString("en-IN")}</dd></div>)}</dl>}
  </section>;
}

export default function CallingSummary({ sources, revision }) {
  const [form, setForm] = useState(defaults);
  const [applied, setApplied] = useState(defaults);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const ink = useChartInk();
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    (async () => {
      try {
        const response = await authFetch(`/api/sales/summary?${new URLSearchParams(applied)}`, { signal: controller.signal, cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load calling summary");
        if (!controller.signal.aborted) setResult(data);
      } catch (error) {
        if (!controller.signal.aborted) { setError(error.message); setResult(null); }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [applied, revision, retry]);
  function apply(event) {
    event.preventDefault();
    try {
      validateSummaryRange(form.from, form.to, istDate());
      setApplied({ ...form });
    } catch (error) { setError(error.message); }
  }
  const totals = result?.totals || {};
  return <section aria-label="Date-range calling summary" className={styles.summary}>
    <form onSubmit={apply} className={styles.summaryFilters}>
      <FormInput label="From date" name="summary_from" type="date" required maxDate={istDate()} value={form.from} onValueChange={(value) => set("from", value)} />
      <FormInput label="To date" name="summary_to" type="date" required maxDate={istDate()} value={form.to} onValueChange={(value) => set("to", value)} />
      <FormSelect label="Source" name="summary_source" value={form.source}
        options={sources.map((source) => ({ value: source.id, label: source.name }))} includeAll allLabel="All sources"
        isSearchable onValueChange={(value) => set("source", value)} />
      <button type="submit" className={styles.primary} disabled={loading}><RefreshCw size={16} />Apply range</button>
    </form>
    {loading && <p role="status" className={styles.muted}>Loading summary...</p>}
    {error && <div role="alert" className={styles.error}>{error}<button type="button" className={styles.secondary} onClick={() => setRetry((value) => value + 1)}>Retry</button></div>}
    {!loading && result && <>
      <div className={styles.metricHeading}>
        <h3>{formatDateDDMonYYYY(result.range.from)} to {formatDateDDMonYYYY(result.range.to)}</h3>
        <span className={styles.muted}>{result.role === "admin" ? "Team calls" : "Your recorded calls"} / India time</span>
      </div>
      <dl className={styles.summaryTotals}>
        {[["Calls dialed", totals.dialed], ["Connected", totals.connected], ["Unique leads called", totals.unique_leads],
          ["Interested / Follow-up calls", totals.interested], ["Not interested calls", totals.not_interested], ["Meeting-scheduled calls", totals.meetings]]
          .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{Number(value || 0).toLocaleString("en-IN")}</dd></div>)}
      </dl>
      {totals.dialed > 0 ? <div className={styles.summaryChart}>
        <Bar role="img" aria-label="Calling activity for selected date range" data={{
          labels: result.daily.map((row) => formatDateDDMonYYYY(row.date)),
          datasets: [
            { label: "Connected", data: result.daily.map((row) => row.connected), backgroundColor: "#0d9488" },
            { label: "Not connected", data: result.daily.map((row) => row.dialed - row.connected), backgroundColor: "#eab308" },
          ],
        }} options={{ responsive: true, maintainAspectRatio: false, animation: false,
          plugins: { legend: { position: "bottom", labels: { color: ink } } },
          scales: { x: { stacked: true, ticks: { color: ink, maxTicksLimit: 8, maxRotation: 0 }, grid: { display: false } },
            y: { stacked: true, beginAtZero: true, ticks: { color: ink, precision: 0 }, grid: { color: "rgba(148,163,184,.18)" } } },
        }} />
      </div> : <p className={styles.muted}>No recorded calls in this range.</p>}
      <div className={styles.summaryBreakdowns}>
        <StatusTable title="Call outcomes in selected range" entries={result.outcomes || []} />
        <StatusTable title={`Current active lead status (${result.active_leads || 0})`} entries={result.statuses || []} />
      </div>
      <details><summary>Daily totals</summary>
        <dl className={styles.summaryDaily}>{(result.daily || []).map((row) => <div key={row.date}>
          <dt>{formatDateDDMonYYYY(row.date)}</dt><dd>{row.dialed} calls / {row.connected} connected</dd>
        </div>)}</dl>
      </details>
    </>}
  </section>;
}
