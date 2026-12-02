-- ============================================================
-- Contenido ADICIONAL (extraordinario): trazabilidad para auditoría de
-- talento humano y nómina. Separado del plan ordinario de la semana.
-- Ejecutar UNA vez en el SQL Editor de Supabase. Es idempotente.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.extra_content_logs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date           DATE        NOT NULL,                  -- día de producción
  role           TEXT        NOT NULL,                  -- disenador_ai | community_manager
  owner_id       TEXT        NOT NULL,                  -- quien produce
  owner_name     TEXT        NOT NULL,
  project_name   TEXT        NOT NULL,                  -- Casa Luifer | Montana
  format_key     TEXT        NOT NULL,
  format_label   TEXT        NOT NULL,                  -- legible sin depender del código
  quantity       INT         NOT NULL CHECK (quantity BETWEEN 1 AND 100),
  description    TEXT        NOT NULL,                  -- motivo / quién lo solicitó
  evidence_urls  TEXT[]      NOT NULL DEFAULT '{}',     -- imágenes de las piezas
  status         TEXT        NOT NULL DEFAULT 'registrado'
                 CHECK (status IN ('registrado','anulado')),   -- el director solo recibe; no aprueba
  cancelled_by   TEXT,
  cancelled_at   TIMESTAMPTZ,
  status_history JSONB       NOT NULL DEFAULT '[]'::jsonb,  -- bitácora (registro y, si aplica, anulación)
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()         -- sello de auditoría (hora del servidor)
);

-- ── ACTUALIZACIÓN de una tabla creada con la versión anterior (con flujo de aprobación) ──
-- Es seguro en instalaciones nuevas (no hace nada) y conserva todos los registros existentes.
ALTER TABLE public.extra_content_logs
  ADD COLUMN IF NOT EXISTS cancelled_by TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;

-- el trigger viejo impediría migrar los estados; se recrea más abajo
DROP TRIGGER IF EXISTS trg_extra_content_rules ON public.extra_content_logs;

-- quitar la restricción antigua de estados (pendiente/aprobado/rechazado/anulado)
DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.extra_content_logs'::regclass
      AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.extra_content_logs DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

-- migrar registros antiguos: pendiente/aprobado -> registrado; rechazado -> anulado.
-- La revisión previa NO se pierde: sus columnas y su historial se conservan para auditoría.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'extra_content_logs' AND column_name = 'reviewed_by'
  ) THEN
    EXECUTE $q$
      UPDATE public.extra_content_logs SET
        cancelled_by = CASE WHEN status = 'rechazado' THEN COALESCE(reviewed_by, 'sistema') ELSE cancelled_by END,
        cancelled_at = CASE WHEN status = 'rechazado' THEN COALESCE(reviewed_at, NOW()) ELSE cancelled_at END,
        status_history = COALESCE(status_history, '[]'::jsonb) || jsonb_build_array(
          jsonb_build_object(
            'status', CASE WHEN status = 'rechazado' THEN 'anulado' ELSE 'registrado' END,
            'by', 'sistema',
            'note', 'Migración: el director ya no aprueba/rechaza. Estado previo: ' || status,
            'at', NOW()
          )
        ),
        status = CASE WHEN status = 'rechazado' THEN 'anulado' ELSE 'registrado' END
      WHERE status IN ('pendiente', 'aprobado', 'rechazado')
    $q$;
  END IF;
END $$;

ALTER TABLE public.extra_content_logs ALTER COLUMN status SET DEFAULT 'registrado';
ALTER TABLE public.extra_content_logs DROP CONSTRAINT IF EXISTS extra_content_logs_status_check;
ALTER TABLE public.extra_content_logs
  ADD CONSTRAINT extra_content_logs_status_check CHECK (status IN ('registrado', 'anulado'));

CREATE INDEX IF NOT EXISTS extra_content_logs_date_idx  ON public.extra_content_logs (date);
CREATE INDEX IF NOT EXISTS extra_content_logs_owner_idx ON public.extra_content_logs (owner_id, date);

-- RLS con el mismo modelo permisivo del resto de tablas (endurecer luego por usuario)
ALTER TABLE public.extra_content_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Full access extra_content_logs" ON public.extra_content_logs;
CREATE POLICY "Full access extra_content_logs" ON public.extra_content_logs
  FOR ALL USING (true) WITH CHECK (true);

-- Reglas de integridad / auditoría (se aplican en el SERVIDOR, no dependen del navegador):
--  * INSERT: solo lunes a viernes de la semana actual, hasta hoy (hora de Bogotá); exige
--    evidencia y motivo; fuerza estado 'registrado', fecha de creación y primer evento del historial.
--  * UPDATE: los datos del registro son inmutables; lo único permitido es ANULAR (quien lo registró),
--    y queda en el historial. Un registro anulado no se puede reabrir.
--  * DELETE: permitido solo para registros de la semana actual (el dueño elimina desde la app).
CREATE OR REPLACE FUNCTION public.enforce_extra_content_rules()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  today      DATE := (NOW() AT TIME ZONE 'America/Bogota')::DATE;
  week_start DATE := date_trunc('week', (NOW() AT TIME ZONE 'America/Bogota'))::DATE; -- lunes
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- se puede eliminar solo contenido de la semana actual; semanas anteriores quedan intactas
    IF OLD.date < week_start THEN
      RAISE EXCEPTION 'No se puede eliminar contenido adicional de semanas anteriores a la actual.'
        USING ERRCODE = 'P0001';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.date < week_start OR NEW.date > today OR EXTRACT(ISODOW FROM NEW.date) > 5 THEN
      RAISE EXCEPTION 'Solo se puede registrar contenido adicional de lunes a viernes de la semana actual, hasta hoy (día %).', NEW.date
        USING ERRCODE = 'P0001';
    END IF;
    IF COALESCE(cardinality(NEW.evidence_urls), 0) < 1 THEN
      RAISE EXCEPTION 'Adjunta al menos una imagen de evidencia del contenido adicional.' USING ERRCODE = 'P0001';
    END IF;
    IF char_length(btrim(COALESCE(NEW.description, ''))) < 10 THEN
      RAISE EXCEPTION 'Describe el motivo del contenido adicional y quién lo solicitó (mínimo 10 caracteres).' USING ERRCODE = 'P0001';
    END IF;

    NEW.status         := 'registrado';
    NEW.cancelled_by   := NULL;
    NEW.cancelled_at   := NULL;
    NEW.created_at     := NOW();
    NEW.status_history := jsonb_build_array(
      jsonb_build_object('status', 'registrado', 'by', NEW.owner_name, 'at', NOW())
    );
    RETURN NEW;
  END IF;

  -- UPDATE ------------------------------------------------------------
  IF NEW.date          IS DISTINCT FROM OLD.date
  OR NEW.role          IS DISTINCT FROM OLD.role
  OR NEW.owner_id      IS DISTINCT FROM OLD.owner_id
  OR NEW.owner_name    IS DISTINCT FROM OLD.owner_name
  OR NEW.project_name  IS DISTINCT FROM OLD.project_name
  OR NEW.format_key    IS DISTINCT FROM OLD.format_key
  OR NEW.format_label  IS DISTINCT FROM OLD.format_label
  OR NEW.quantity      IS DISTINCT FROM OLD.quantity
  OR NEW.description   IS DISTINCT FROM OLD.description
  OR NEW.evidence_urls IS DISTINCT FROM OLD.evidence_urls
  OR NEW.created_at    IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Los datos de un registro de contenido adicional no se pueden modificar; solo se puede anular.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'anulado' THEN
      RAISE EXCEPTION 'Un registro anulado no se puede reabrir.' USING ERRCODE = 'P0001';
    END IF;
    IF NEW.status <> 'anulado' THEN
      RAISE EXCEPTION 'Solo se permite anular un registro.' USING ERRCODE = 'P0001';
    END IF;
    IF NEW.cancelled_by IS NULL OR btrim(NEW.cancelled_by) = '' THEN
      RAISE EXCEPTION 'Indica quién anula el registro.' USING ERRCODE = 'P0001';
    END IF;

    NEW.cancelled_at   := NOW();
    NEW.status_history := COALESCE(OLD.status_history, '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object('status', 'anulado', 'by', NEW.cancelled_by, 'at', NOW())
    );
  ELSE
    -- sin cambio de estado: el historial y la anulación no se tocan a mano
    NEW.status_history := OLD.status_history;
    NEW.cancelled_by   := OLD.cancelled_by;
    NEW.cancelled_at   := OLD.cancelled_at;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_extra_content_rules ON public.extra_content_logs;
CREATE TRIGGER trg_extra_content_rules
  BEFORE INSERT OR UPDATE OR DELETE ON public.extra_content_logs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_extra_content_rules();
