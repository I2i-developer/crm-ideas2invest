import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabaseServer";
import { getAuthContext, canSubmitEod } from "@/lib/auth/permissions";
import { getTaskDataClient } from "@/lib/tasks/assignees";
import { performanceRange, summarizePersonalPerformance } from "@/lib/personalPerformance";

export const dynamic = "force-dynamic";

async function allRows(query) {
  const rows = [];
  const size = 500;
  for (let offset = 0; ; offset += size) {
    const { data, error } = await query().order("id").range(offset, offset + size - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < size) return rows;
  }
}

export async function GET(request) {
  const supabase = await createClient(request);
  const { user, role } = await getAuthContext(supabase);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canSubmitEod(role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const days = Number(new URL(request.url).searchParams.get("days") ?? 7);
  if (![7, 30, 90].includes(days)) return NextResponse.json({ error: "Choose 7, 30, or 90 days" }, { status: 400 });

  const db = getTaskDataClient(supabase);
  const range = performanceRange(days);
  try {
    const { data: profile, error } = await db.from("profiles").select("is_active, status").eq("id", user.id).maybeSingle();
    if (error) throw error;
    if (!profile || profile.is_active === false || String(profile.status || "").toLowerCase() === "inactive") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const [tasks, reports, work, calls] = await Promise.all([
      allRows(() => db.from("tasks").select("id, status, due_date, completed_at, task_assignments!inner(user_id)")
        .eq("task_assignments.user_id", user.id)),
      allRows(() => db.from("operation_eod_reports").select("id, status")
        .eq("created_by", user.id).is("operation_hidden_at", null).gte("report_date", range.from).lte("report_date", range.to)),
      role === "operations" ? allRows(() => db.from("operation_self_tasks").select("id, status, task_date")
        .eq("created_by", user.id).eq("is_archived", false).gte("task_date", range.from).lte("task_date", range.to)) : [],
      role === "sales" ? allRows(() => db.from("sales_activities").select("id, created_at, connected, status")
        .eq("actor_id", user.id).eq("kind", "call").gte("created_at", range.start).lt("created_at", range.end)) : [],
    ]);
    return NextResponse.json({
      role, range: { from: range.from, to: range.to }, ...summarizePersonalPerformance({ range, tasks, reports, work, calls }),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Personal performance query failed", error);
    return NextResponse.json({ error: "Unable to load your performance" }, { status: 500 });
  }
}
