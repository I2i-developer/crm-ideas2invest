const DAY_MS = 86400000;
const indiaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });

export function performanceRange(days, now = new Date()) {
  const to = indiaDate.format(now);
  const today = new Date(`${to}T00:00:00Z`);
  const dates = Array.from({ length: days }, (_, index) =>
    new Date(+today - (days - index - 1) * DAY_MS).toISOString().slice(0, 10));
  return { dates, from: dates[0], to, start: new Date(`${dates[0]}T00:00:00+05:30`).toISOString(), end: new Date(+new Date(`${to}T00:00:00+05:30`) + DAY_MS).toISOString() };
}

export function summarizePersonalPerformance({ range, tasks, reports, work, calls }) {
  const trend = new Map(range.dates.map((date) => [date, { date, completed: 0, calls: 0, connected: 0, work: 0 }]));
  const result = { open: 0, overdue: 0, completed: 0, onTime: 0, withDueDate: 0,
    submitted: 0, reviewed: 0, drafts: 0, tracked: 0, trackedDone: 0,
    dialed: 0, connected: 0, meetings: 0 };
  for (const task of new Map(tasks.map((task) => [task.id, task])).values()) {
    const status = String(task.status || "").trim().toLowerCase();
    if (["cancelled", "canceled"].includes(status)) continue;
    if (status !== "completed") {
      result.open++;
      if (task.due_date && task.due_date < range.to) result.overdue++;
      continue;
    }
    if (!task.completed_at) continue;
    const date = indiaDate.format(new Date(task.completed_at));
    const day = trend.get(date);
    if (!day) continue;
    day.completed++;
    result.completed++;
    if (task.due_date) {
      result.withDueDate++;
      if (date <= task.due_date) result.onTime++;
    }
  }
  for (const report of reports) {
    if (report.status === "Draft") result.drafts++;
    if (["Submitted", "Reviewed"].includes(report.status)) result.submitted++;
    if (report.status === "Reviewed") result.reviewed++;
  }
  for (const item of work) {
    if (item.status === "Cancelled") continue;
    result.tracked++;
    if (item.status === "Done") result.trackedDone++;
    const day = trend.get(item.task_date);
    if (day) day.work++;
  }
  for (const call of calls) {
    const day = trend.get(indiaDate.format(new Date(call.created_at)));
    if (!day) continue;
    result.dialed++;
    day.calls++;
    if (call.connected) { result.connected++; day.connected++; }
    if (call.status === "Meeting Schedule") result.meetings++;
  }
  return { ...result, trend: [...trend.values()] };
}
