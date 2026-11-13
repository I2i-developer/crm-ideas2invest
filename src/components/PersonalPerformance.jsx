"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BarChart3, ClipboardCheck, Clock3, ListTodo, PhoneCall, RefreshCw } from "lucide-react";
import { Bar } from "react-chartjs-2";
import { BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, Tooltip } from "chart.js";
import PageHeader from "@/components/PageHeader";
import { authFetch } from "@/lib/authFetch";

ChartJS.register(BarElement, CategoryScale, Legend, LinearScale, Tooltip);
const dayLabel = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const dateLabel = (date) => dayLabel.format(new Date(date));

function Stats({ items }) {
  return <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
    {items.map(([label, value, note]) => <div key={label} className="min-w-0 rounded-lg border border-slate-200 bg-white p-3 sm:p-4">
      <dt className="text-sm font-medium text-slate-600">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums text-slate-950">{value}</dd>
      {note && <dd className="mt-1 text-xs text-slate-500">{note}</dd>}
    </div>)}
  </dl>;
}

export default function PersonalPerformance() {
  const [days, setDays] = useState(7);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setDark(root.classList.contains("dark"));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const response = await authFetch(`/api/my-performance?days=${days}`, { signal: controller.signal, cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load your performance");
        if (!controller.signal.aborted) setResult({ days, attempt, data });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ days, attempt, error: error.message });
      }
    })();
    return () => controller.abort();
  }, [days, attempt]);

  const current = result?.days === days && result.attempt === attempt ? result : null;
  const data = current?.data;
  const sales = data?.role === "sales";
  const series = sales ? [
    ["Tasks completed", "completed", "#2563eb"],
    ["Calls dialed", "calls", "#0d9488"],
  ] : [
    ["Tasks completed", "completed", "#2563eb"],
    ["Work entries", "work", "#0d9488"],
  ];
  const ink = dark ? "#cbd5e1" : "#475569";
  const grid = dark ? "#334155" : "#e2e8f0";

  return <div className="space-y-5">
    <PageHeader title="My Performance" eyebrow="Personal activity" icon={BarChart3} compact />
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1" role="group" aria-label="Activity period">
        {[7, 30, 90].map((period) => <button key={period} type="button" aria-pressed={days === period}
          onClick={() => setDays(period)}
          className={`rounded-md px-3 py-2 text-sm font-semibold ${days === period ? "bg-blue-600 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
          {period} days
        </button>)}
      </div>
      {data && <p className="text-sm text-slate-600">{dateLabel(data.range.from)} to {dateLabel(data.range.to)} · India time</p>}
    </div>
    {!current && <p role="status" className="text-sm text-slate-600">Loading your performance...</p>}
    {current?.error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700 dark:text-red-300">
      {current.error}
      <button type="button" onClick={() => setAttempt(attempt + 1)} className="inline-flex items-center gap-2 rounded-lg border border-current px-3 py-2"><RefreshCw size={15} />Retry</button>
    </div>}
    {data && <>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 font-semibold text-slate-950"><ListTodo size={18} />Assigned tasks</h2>
          <Link href="/dashboard/tasks" className="text-sm font-semibold text-blue-700 dark:text-blue-300">View tasks</Link>
        </div>
        <Stats items={[
          ["Open now", data.open],
          ["Overdue now", data.overdue],
          ["Completed in period", data.completed],
          ["On time in period", data.withDueDate ? `${Math.round(data.onTime / data.withDueDate * 100)}%` : "N/A",
            data.withDueDate ? `${data.onTime} of ${data.withDueDate} with a due date` : "No completions with a due date"],
        ]} />
      </section>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 font-semibold text-slate-950"><ClipboardCheck size={18} />EOD reports in period</h2>
          <Link href={sales ? "/sales/eod-report" : "/operations/eod-report"} className="text-sm font-semibold text-blue-700 dark:text-blue-300">View reports</Link>
        </div>
        <Stats items={[["Submitted", data.submitted, "Includes reviewed reports"], ["Reviewed", data.reviewed], ["Drafts", data.drafts]]} />
      </section>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 font-semibold text-slate-950">{sales ? <PhoneCall size={18} /> : <Clock3 size={18} />}{sales ? "Calling activity in period" : "My work tracker in period"}</h2>
          <Link href={sales ? "/sales" : "/operations/my-work-tracker"} className="text-sm font-semibold text-blue-700 dark:text-blue-300">{sales ? "Open Calling Desk" : "Open work tracker"}</Link>
        </div>
        <Stats items={sales ? [["Calls dialed", data.dialed], ["Connected", data.connected],
          ["Connect rate", data.dialed ? `${Math.round(data.connected / data.dialed * 100)}%` : "N/A"],
          ["Calls that scheduled meetings", data.meetings]] : [["Work entries", data.tracked, "Entries you created"], ["Marked done", data.trackedDone]]} />
      </section>
      <section className="space-y-3 border-t border-slate-200 pt-4">
        <h2 className="font-semibold text-slate-950">Daily activity</h2>
        {data.trend.some((day) => series.some(([, key]) => day[key])) ? <>
          <div className="relative h-56 min-w-0 sm:h-64">
            <Bar role="img" aria-label="Daily activity chart" data={{
              labels: data.trend.map(({ date }) => dateLabel(date)),
              datasets: series.map(([label, key, backgroundColor]) => ({ label, data: data.trend.map((day) => day[key]), backgroundColor, borderRadius: 3 })),
            }} options={{ responsive: true, maintainAspectRatio: false, animation: false,
              plugins: { legend: { labels: { color: ink } } },
              scales: { x: { ticks: { color: ink, maxTicksLimit: 8, maxRotation: 0 }, grid: { display: false } },
                y: { beginAtZero: true, ticks: { color: ink, precision: 0 }, grid: { color: grid } } },
            }} />
          </div>
          <details className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
            <summary className="cursor-pointer font-semibold text-slate-700">Daily totals</summary>
            <table className="mt-2 w-full text-left text-slate-700">
              <thead><tr><th scope="col" className="py-2 pr-2">Date</th>{series.map(([label, key]) => <th scope="col" className="py-2 pr-2" key={key}>{label}</th>)}</tr></thead>
              <tbody>{data.trend.slice().reverse().map((day) => <tr key={day.date} className="border-t border-slate-200"><th scope="row" className="py-2 pr-2 font-medium">{dateLabel(day.date)}</th>{series.map(([, key]) => <td className="py-2 tabular-nums" key={key}>{day[key]}</td>)}</tr>)}</tbody>
            </table>
          </details>
        </> : <p className="text-sm text-slate-600">No daily activity recorded in this period.</p>}
      </section>
    </>}
  </div>;
}
