-- ============================================================
-- GESTOR DE NOVEDADES (permisos, incapacidades, vacaciones, otros)
-- Trazabilidad completa por integrante: quién reporta, qué, cuándo, quién lo
-- revisó y cada cambio de estado queda sellado en status_history.
-- Ejecutar UNA vez en el SQL Editor de Supabase. Es idempotente.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.novedades (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Quién reporta
  owner_id        TEXT        NOT NULL,                 -- id canónico del integrante
  owner_name      TEXT        NOT NULL,
  owner_role      TEXT        NOT NULL DEFAULT '',      -- disenador_ai | community_manager | ...
  created_by      TEXT        NOT NULL DEFAULT '',      -- quien creó el registro (el propio integrante o el admin)

  -- Qué
  type            TEXT        NOT NULL CHECK (type IN ('permiso', 'incapacidad', 'vacaciones', 'otro')),
  all_day         BOOLEAN     NOT NULL DEFAULT TRUE,
  start_date      DATE        NOT NULL,
  end_date        DATE        NOT NULL,
  start_time      TIME,
  end_time        TIME,
  reason_category TEXT        NOT NULL DEFAULT '',
  reason          TEXT        NOT NULL DEFAULT '',      -- confidencial: solo el dueño y el admin

  -- Cobertura
  backup_id       TEXT,
  backup_name     TEXT,
  impact          TEXT        NOT NULL DEFAULT 'bajo' CHECK (impact IN ('alto', 'medio', 'bajo')),
  contingency     JSONB       NOT NULL DEFAULT '[]'::jsonb,   -- [{ "label", "detail", "done" }]

  -- Flujo y auditoría
  status          TEXT        NOT NULL DEFAULT 'borrador'
                  CHECK (status IN ('borrador', 'pendiente', 'aprobado', 'rechazado', 'anulado')),
  status_by       TEXT,                                 -- quién ejecutó el último cambio de estado
  status_note     TEXT,                                 -- nota del último cambio de estado
  status_history  JSONB       NOT NULL DEFAULT '[]'::jsonb,   -- [{ "status", "by", "at", "note" }]
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT novedades_dates_ok CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS novedades_owner_idx  ON public.novedades (owner_id);
CREATE INDEX IF NOT EXISTS novedades_dates_idx  ON public.novedades (start_date, end_date);
CREATE INDEX IF NOT EXISTS novedades_status_idx ON public.novedades (status);

ALTER TABLE public.novedades ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Full access novedades" ON public.novedades;
CREATE POLICY "Full access novedades" ON public.novedades
  FOR ALL USING (true) WITH CHECK (true);

-- ------------------------------------------------------------
-- Reglas de integridad y trazabilidad (se aplican con la hora del servidor):
--  * Un reporte nuevo nace como borrador, pendiente o aprobado (registro directo del admin).
--  * Al enviarlo (no borrador) se exige motivo (mín. 10 caracteres) y horario coherente.
--  * Transiciones válidas: borrador→pendiente|anulado · pendiente→aprobado|rechazado|anulado
--    · aprobado→anulado. Rechazado y anulado son finales.
--  * Fuera de borrador los datos del reporte son inmutables; solo se puede cambiar
--    backup, impacto y plan de contingencia (lo gestiona el admin).
--  * Cada cambio de estado se sella en status_history con quién, cuándo y nota.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_novedades_rules()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('borrador', 'pendiente', 'aprobado') THEN
      RAISE EXCEPTION 'Un reporte nuevo solo puede crearse como borrador, pendiente o aprobado.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- Validación de contenido al salir de borrador (o al crear ya enviado)
  IF NEW.status <> 'borrador' AND NEW.status <> 'anulado'
     AND (TG_OP = 'INSERT' OR OLD.status = 'borrador') THEN
    IF char_length(btrim(COALESCE(NEW.reason, ''))) < 10 THEN
      RAISE EXCEPTION 'Describe el motivo de la novedad (mínimo 10 caracteres).' USING ERRCODE = 'P0001';
    END IF;
    IF NEW.all_day = FALSE THEN
      IF NEW.start_time IS NULL OR NEW.end_time IS NULL OR NEW.end_time <= NEW.start_time THEN
        RAISE EXCEPTION 'El horario del permiso no es válido: la hora final debe ser posterior a la inicial.' USING ERRCODE = 'P0001';
      END IF;
      IF NEW.start_date <> NEW.end_date THEN
        RAISE EXCEPTION 'Un permiso por horas debe ser de un solo día.' USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.created_at     := NOW();
    NEW.updated_at     := NOW();
    NEW.status_by      := COALESCE(NULLIF(btrim(COALESCE(NEW.created_by, '')), ''), NEW.owner_name);
    NEW.status_history := jsonb_build_array(
      jsonb_build_object('status', NEW.status, 'by', NEW.status_by, 'at', NOW(), 'note', COALESCE(NEW.status_note, ''))
    );
    RETURN NEW;
  END IF;

  -- UPDATE ------------------------------------------------------------
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'El dueño y el origen de un reporte no se pueden modificar.' USING ERRCODE = 'P0001';
  END IF;

  IF OLD.status IN ('rechazado', 'anulado') THEN
    RAISE EXCEPTION 'Un reporte % ya no se puede modificar.', OLD.status USING ERRCODE = 'P0001';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'borrador'  AND NEW.status IN ('pendiente', 'anulado')) OR
      (OLD.status = 'pendiente' AND NEW.status IN ('aprobado', 'rechazado', 'anulado')) OR
      (OLD.status = 'aprobado'  AND NEW.status = 'anulado')
    ) THEN
      RAISE EXCEPTION 'Transición de estado no permitida: % → %.', OLD.status, NEW.status USING ERRCODE = 'P0001';
    END IF;
    IF NEW.status_by IS NULL OR btrim(NEW.status_by) = '' THEN
      RAISE EXCEPTION 'Indica quién realiza el cambio de estado.' USING ERRCODE = 'P0001';
    END IF;
    NEW.status_history := COALESCE(OLD.status_history, '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object('status', NEW.status, 'by', NEW.status_by, 'at', NOW(), 'note', COALESCE(NEW.status_note, ''))
    );
  ELSE
    -- sin cambio de estado: el historial no se toca a mano
    NEW.status_history := OLD.status_history;
    NEW.status_by      := OLD.status_by;
    NEW.status_note    := OLD.status_note;

    IF OLD.status <> 'borrador' AND (
         NEW.type            IS DISTINCT FROM OLD.type
      OR NEW.all_day         IS DISTINCT FROM OLD.all_day
      OR NEW.start_date      IS DISTINCT FROM OLD.start_date
      OR NEW.end_date        IS DISTINCT FROM OLD.end_date
      OR NEW.start_time      IS DISTINCT FROM OLD.start_time
      OR NEW.end_time        IS DISTINCT FROM OLD.end_time
      OR NEW.reason_category IS DISTINCT FROM OLD.reason_category
      OR NEW.reason          IS DISTINCT FROM OLD.reason
      OR NEW.owner_name      IS DISTINCT FROM OLD.owner_name
    ) THEN
      RAISE EXCEPTION 'Un reporte ya enviado no se puede editar; anúlalo y crea uno nuevo.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_novedades_rules ON public.novedades;
CREATE TRIGGER trg_novedades_rules
  BEFORE INSERT OR UPDATE ON public.novedades
  FOR EACH ROW EXECUTE FUNCTION public.enforce_novedades_rules();

-- Los borradores se pueden eliminar; todo lo demás queda para auditoría (se anula, no se borra).
CREATE OR REPLACE FUNCTION public.protect_novedades_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status <> 'borrador' THEN
    RAISE EXCEPTION 'Solo se pueden eliminar borradores. Un reporte enviado se anula y queda en el historial.' USING ERRCODE = 'P0001';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_novedades_delete ON public.novedades;
CREATE TRIGGER trg_novedades_delete
  BEFORE DELETE ON public.novedades
  FOR EACH ROW EXECUTE FUNCTION public.protect_novedades_delete();
