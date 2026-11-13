const metrics = [
  ["dialed", "Calls dialed"], ["connected", "Calls connected"],
  ["interested", "Interested / follow-up calls"], ["non_interested", "Not interested calls"],
  ["meeting_scheduled", "Meetings scheduled"],
];

export function buildCallingEodPrefill(row, source, date) {
  const count = (key) => Math.max(0, Number(row?.[key]) || 0);
  return {
    report_date: date,
    work_summary: `Calling activity for ${source} on ${date}.`,
    completed_work: metrics.map(([key, label], index) => `${index + 1}. [${source}] ${label}: ${count(key)}`).join("\n"),
    client_followups: `[${source}] Interested / follow-up calls: ${count("interested")}; meetings scheduled: ${count("meeting_scheduled")}.`,
  };
}

export function combineEodWork(report) {
  return [report?.work_summary, report?.completed_work].map((value) => String(value || "").trim()).filter(Boolean).join("\n\n");
}

export function mergeCallingEodPrefill(current, prefill) {
  const append = (existing, added) => !existing ? added : existing.includes(added) ? existing : `${existing}\n${added}`;
  return {
    ...current,
    work_summary: "",
    completed_work: append(combineEodWork(current), combineEodWork(prefill)),
    client_followups: append(current.client_followups || "", prefill.client_followups),
  };
}
