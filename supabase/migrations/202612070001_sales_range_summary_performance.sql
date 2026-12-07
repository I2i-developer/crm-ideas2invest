BEGIN;

-- Cover the queue's source/status/sort and historical activity range scans.
CREATE INDEX IF NOT EXISTS sales_active_source_status_updated_idx
  ON public.sales_leads(source_id, status, updated_at DESC, id) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS sales_call_actor_date_lead_idx
  ON public.sales_activities(actor_id, created_at, lead_id) WHERE kind = 'call';
CREATE INDEX IF NOT EXISTS sales_call_date_lead_idx
  ON public.sales_activities(created_at, lead_id) WHERE kind = 'call';

CREATE OR REPLACE FUNCTION public.sales_range_summary(p_from date, p_to date, p_source uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r text := public.sales_actor_role();
  result jsonb;
BEGIN
  IF r IS NULL THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_from > p_to OR p_to - p_from > 365
    OR p_to > (now() AT TIME ZONE 'Asia/Kolkata')::date
  THEN RAISE EXCEPTION 'Choose a valid date range of up to 366 days ending today or earlier'; END IF;
  IF p_source IS NOT NULL THEN PERFORM public.sales_resolve_source(p_source); END IF;

  WITH visible AS MATERIALIZED (
    SELECT l.id, l.status, l.archived_at
    FROM public.sales_leads l
    WHERE (p_source IS NULL OR l.source_id = p_source)
      AND (r = 'admin' OR auth.uid() = ANY(l.assigned_user_ids))
  ), calls AS MATERIALIZED (
    SELECT a.lead_id, a.status, a.connected, (a.created_at AT TIME ZONE 'Asia/Kolkata')::date AS day
    FROM public.sales_activities a JOIN visible v ON v.id = a.lead_id
    WHERE a.kind = 'call' AND (r = 'admin' OR a.actor_id = auth.uid())
      AND a.created_at >= (p_from::timestamp AT TIME ZONE 'Asia/Kolkata')
      AND a.created_at < ((p_to + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
  ), days AS (
    SELECT p_from + n AS day FROM generate_series(0, p_to - p_from) n
  ), daily AS (
    SELECT day, count(*) AS dialed, count(*) FILTER (WHERE connected) AS connected
    FROM calls GROUP BY day
  )
  SELECT jsonb_build_object(
    'totals', (SELECT jsonb_build_object(
      'dialed', count(*), 'connected', count(*) FILTER (WHERE connected),
      'unique_leads', count(DISTINCT lead_id),
      'interested', count(*) FILTER (WHERE status IN ('Call back later','Follow up','Meeting Schedule','Follow up after meeting')),
      'not_interested', count(*) FILTER (WHERE status = 'Not Interested'),
      'meetings', count(*) FILTER (WHERE status = 'Meeting Schedule')
    ) FROM calls),
    'active_leads', (SELECT count(*) FROM visible WHERE archived_at IS NULL),
    'new_leads', (SELECT count(*) FROM visible WHERE archived_at IS NULL AND status = 'New'),
    'statuses', (SELECT coalesce(jsonb_agg(jsonb_build_object('status',status,'count',total) ORDER BY status),'[]'::jsonb)
      FROM (SELECT status, count(*) AS total FROM visible WHERE archived_at IS NULL GROUP BY status) s),
    'outcomes', (SELECT coalesce(jsonb_agg(jsonb_build_object('status',status,'count',total) ORDER BY total DESC,status),'[]'::jsonb)
      FROM (SELECT status, count(*) AS total FROM calls GROUP BY status) s),
    'daily', (SELECT jsonb_agg(jsonb_build_object('date',d.day,'dialed',coalesce(c.dialed,0),'connected',coalesce(c.connected,0)) ORDER BY d.day)
      FROM days d LEFT JOIN daily c ON c.day = d.day)
  ) INTO result;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.sales_range_summary(date,date,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sales_range_summary(date,date,uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
