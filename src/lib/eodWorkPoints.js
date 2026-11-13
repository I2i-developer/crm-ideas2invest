export function parseWorkPoints(value) {
  const points = [];
  for (const raw of String(value || "").split(/\r?\n/)) {
    const line = raw.trim();
    const child = line.startsWith("-");
    const text = (child ? line.slice(1) : line.replace(/^\d+[.)]\s+/, "")).trim();
    if (!text) continue;
    if (child && points.length) points.at(-1).children.push(text);
    else points.push({ text, children: [] });
  }
  return points;
}
