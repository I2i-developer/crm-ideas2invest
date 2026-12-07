import { salesContext, salesJson, salesError } from "@/lib/sales/server";
import { istDate, sourceId } from "@/lib/sales/rules";
import { validateSummaryRange } from "@/lib/sales/summaryRange";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const ctx = await salesContext(request);
  if (ctx.error) return ctx.error;
  try {
    const params = new URL(request.url).searchParams;
    const { from, to } = validateSummaryRange(params.get("from"), params.get("to"), istDate());
    const source = sourceId(params.get("source"));
    // The authenticated RPC derives identity and team permissions from auth.uid().
    const { data, error } = await ctx.supabase.rpc("sales_range_summary", { p_from: from, p_to: to, p_source: source });
    if (error?.code === "PGRST202" || error?.code === "42883") {
      return salesJson({ error: "Apply Supabase migration 202612070001_sales_range_summary_performance.sql to enable date-range summaries." }, 503);
    }
    if (error) throw error;
    return salesJson({ ...data, range: { from, to }, source, role: ctx.role });
  } catch (error) { return salesError(error); }
}
