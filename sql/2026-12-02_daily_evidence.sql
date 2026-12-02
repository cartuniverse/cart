-- ============================================================
-- Requisito 4.4: evidencia (capturas) obligatoria, dentro de la SEMANA ACTUAL (lunes a viernes).
-- Ejecutar UNA vez en el SQL Editor de Supabase. Es idempotente.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.daily_evidence (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date          DATE        NOT NULL,                 -- día de producción al que respalda
  role          TEXT        NOT NULL DEFAULT 'community_manager',
  owner_id      TEXT        NOT NULL,                 -- quien produce (p.ej. cm_id)
  project_name  TEXT        NOT NULL DEFAULT '',
  format_key    TEXT        NOT NULL,                 -- p.ej. historiaOrganica, carrusel, tiktok
  url           TEXT        NOT NULL,                 -- URL pública en el bucket design-captures
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()    -- sello de auditoría (hora del servidor)
);

CREATE INDEX IF NOT EXISTS daily_evidence_lookup_idx
  ON public.daily_evidence (date, owner_id, project_name, format_key);

-- RLS con el mismo modelo permisivo del resto de tablas (endurecer luego por usuario)
ALTER TABLE public.daily_evidence ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Full access daily_evidence" ON public.daily_evidence;
CREATE POLICY "Full access daily_evidence" ON public.daily_evidence
  FOR ALL USING (true) WITH CHECK (true);

-- Regla de ventana, validada con la hora del SERVIDOR (no con el reloj del cliente):
-- solo se puede insertar / modificar / borrar evidencia de un día entre el LUNES de la
-- semana actual (Bogotá) y HOY, y solo de lunes a viernes. Semanas anteriores = solo lectura.
CREATE OR REPLACE FUNCTION public.enforce_evidence_same_day()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  today      DATE := (NOW() AT TIME ZONE 'America/Bogota')::DATE;
  week_start DATE := date_trunc('week', (NOW() AT TIME ZONE 'America/Bogota'))::DATE; -- lunes
  d          DATE;
BEGIN
  IF TG_OP = 'DELETE' THEN d := OLD.date; ELSE d := NEW.date; END IF;

  IF d < week_start OR d > today OR EXTRACT(ISODOW FROM d) > 5 THEN
    RAISE EXCEPTION 'Solo se puede adjuntar o modificar evidencia de lunes a viernes de la semana actual, hasta hoy (día %, semana desde %).', d, week_start
      USING ERRCODE = 'P0001';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.date < week_start OR OLD.date > today OR EXTRACT(ISODOW FROM OLD.date) > 5 THEN
      RAISE EXCEPTION 'La evidencia de semanas anteriores es de solo lectura.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_evidence_same_day ON public.daily_evidence;
CREATE TRIGGER trg_evidence_same_day
  BEFORE INSERT OR UPDATE OR DELETE ON public.daily_evidence
  FOR EACH ROW EXECUTE FUNCTION public.enforce_evidence_same_day();
