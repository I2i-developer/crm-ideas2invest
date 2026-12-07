export function validateSummaryRange(from, to, today) {
  for (const value of [from, to]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) throw new Error("Choose From and To dates");
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(+date) || date.toISOString().slice(0, 10) !== value) throw new Error("Choose valid calendar dates");
  }
  if (from > to || to > today || Date.parse(to) - Date.parse(from) > 365 * 86400000) {
    throw new Error("Choose a date range of up to 366 days ending today or earlier");
  }
  return { from, to };
}
