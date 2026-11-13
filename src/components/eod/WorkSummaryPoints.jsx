import { parseWorkPoints } from "@/lib/eodWorkPoints";

export default function WorkSummaryPoints({ text, className = "" }) {
  const points = parseWorkPoints(text);
  if (!points.length) return null;
  return (
    <ol className={`list-decimal space-y-1.5 break-words pl-5 text-sm leading-6 text-slate-700 ${className}`}>
      {points.map(({ text, children }, index) => (
        <li key={index}>
          {text}
          {!!children.length && <ul className="list-disc pl-5">
            {children.map((child, index) => <li key={index}>{child}</li>)}
          </ul>}
        </li>
      ))}
    </ol>
  );
}
