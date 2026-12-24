-- Função opcional para execução agendada (ex.: pg_cron no Supabase)
-- Finaliza automaticamente cargas ativas/suspensas que completarem 30 dias
-- sem adição de programação (considerando criação, maior data de daily_schedule e reativações).

CREATE OR REPLACE FUNCTION public.auto_close_inactive_cargos_30d()
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_closed_count integer := 0;
  v_now_iso text := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
BEGIN
  WITH cargo_activity AS (
    SELECT
      c.id,
      GREATEST(
        c.created_at::date,
        COALESCE(
          (
            SELECT MAX((elem->>'date')::date)
            FROM jsonb_array_elements(COALESCE(c.daily_schedule, '[]'::jsonb)) AS elem
            WHERE (elem->>'date') ~ '^\d{4}-\d{2}-\d{2}$'
          ),
          c.created_at::date
        ),
        COALESCE(
          (
            SELECT MAX((h->>'timestamp')::timestamptz::date)
            FROM jsonb_array_elements(COALESCE(c.history, '[]'::jsonb)) AS h
            WHERE COALESCE(h->>'id', '') NOT LIKE 'auto_close_%'
              AND COALESCE(h->>'description', '') NOT ILIKE '%finalizada automaticamente%'
              AND (
                COALESCE(h->>'description', '') ILIKE '%reativada%'
                OR (
                  (
                    COALESCE(h->>'description', '') ILIKE '%agenda diária%'
                    OR COALESCE(h->>'description', '') ILIKE '%agenda diaria%'
                    OR COALESCE(h->>'description', '') ILIKE '%programação%'
                    OR COALESCE(h->>'description', '') ILIKE '%programacao%'
                  )
                  AND COALESCE(h->>'description', '') NOT ILIKE '%para "vazio"%'
                )
              )
          ),
          c.created_at::date
        )
      ) AS last_activity_date
    FROM public.cargos c
    WHERE c.status IS DISTINCT FROM 'Fechada'
  ),
  to_close AS (
    SELECT id, (CURRENT_DATE - last_activity_date) AS inactive_days
    FROM cargo_activity
    WHERE last_activity_date <= (CURRENT_DATE - 30)
  )
  UPDATE public.cargos c
  SET
    status = 'Fechada',
    history = COALESCE(c.history, '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object(
        'id', 'auto_close_' || extract(epoch from now())::bigint || '_' || c.id,
        'userId', 'system',
        'timestamp', v_now_iso,
        'description', 'Carga finalizada automaticamente por ' || tc.inactive_days || ' dias de inatividade (sem adição de programação nos últimos 30 dias).'
      )
    )
  FROM to_close tc
  WHERE c.id = tc.id;

  GET DIAGNOSTICS v_closed_count = ROW_COUNT;
  RETURN v_closed_count;
END;
$$;
