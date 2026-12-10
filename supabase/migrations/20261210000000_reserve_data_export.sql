ALTER TABLE public.data_export_audit DROP CONSTRAINT IF EXISTS data_export_audit_action_check;
ALTER TABLE public.data_export_audit ADD CONSTRAINT data_export_audit_action_check
  CHECK (action IN ('export', 'delete', 'export_pending'));

-- Return zero on admission, or the number of seconds before the next export.
CREATE OR REPLACE FUNCTION public.reserve_data_export(p_user_id text, p_id uuid)
RETURNS integer LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  remaining interval;
BEGIN
  -- Serialize admissions for this user, including their first ever export.
  PERFORM id FROM public.users WHERE id = p_user_id FOR NO KEY UPDATE;
  SELECT max(created_at) + interval '1 hour' - clock_timestamp() INTO remaining
    FROM public.data_export_audit
    WHERE user_id = p_user_id AND action IN ('export', 'export_pending');
  IF remaining > interval '0 seconds' THEN
    RETURN ceil(extract(epoch FROM remaining))::integer;
  END IF;
  INSERT INTO public.data_export_audit (id, user_id, action, created_at)
    VALUES (p_id, p_user_id, 'export_pending', clock_timestamp());
  RETURN 0;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_data_export(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_data_export(text, uuid) TO service_role;
