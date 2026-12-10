-- ============================================================
-- Diseñador AI (Miguel / Samuel): puede registrar contenido adicional de días y semanas
-- ANTERIORES (carga retroactiva). Las fechas FUTURAS siguen prohibidas.
-- El Community Manager conserva la regla anterior (solo semana actual, lunes a viernes, hasta hoy).
-- Ejecutar UNA vez en el SQL Editor de Supabase. Es idempotente.
-- Nota: eliminar un registro sigue limitado a la semana actual (auditoría).
-- ============================================================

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
    IF NEW.role = 'disenador_ai' THEN
      -- Diseñador AI: carga retroactiva permitida (hoy y cualquier día/semana anterior). Futuro NO.
      IF NEW.date > today THEN
        RAISE EXCEPTION 'No se puede registrar contenido adicional en una fecha futura (día %).', NEW.date
          USING ERRCODE = 'P0001';
      END IF;
    ELSIF NEW.date < week_start OR NEW.date > today OR EXTRACT(ISODOW FROM NEW.date) > 5 THEN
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
