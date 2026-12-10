-- Novedades: el solicitante puede EDITAR y ELIMINAR sus reportes mientras sigan
-- en 'borrador' o 'pendiente' (aún sin decisión del admin). Idempotente.
--
--  * Un reporte pendiente se puede editar: la edición queda sellada en status_history
--    ("Editado por …") para no perder la trazabilidad.
--  * Un reporte aprobado, rechazado o anulado NO se edita ni se elimina (se anula).
--  * Se pueden eliminar borradores y pendientes.

CREATE OR REPLACE FUNCTION public.enforce_novedades_rules()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  content_changed BOOLEAN := FALSE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('borrador', 'pendiente', 'aprobado') THEN
      RAISE EXCEPTION 'Un reporte nuevo solo puede crearse como borrador, pendiente o aprobado.' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    content_changed :=
         NEW.type            IS DISTINCT FROM OLD.type
      OR NEW.all_day         IS DISTINCT FROM OLD.all_day
      OR NEW.start_date      IS DISTINCT FROM OLD.start_date
      OR NEW.end_date        IS DISTINCT FROM OLD.end_date
      OR NEW.start_time      IS DISTINCT FROM OLD.start_time
      OR NEW.end_time        IS DISTINCT FROM OLD.end_time
      OR NEW.reason_category IS DISTINCT FROM OLD.reason_category
      OR NEW.reason          IS DISTINCT FROM OLD.reason
      OR NEW.owner_name      IS DISTINCT FROM OLD.owner_name;
  END IF;

  -- Validación de contenido al enviar, al crear ya enviado o al editar un pendiente
  IF NEW.status <> 'borrador' AND NEW.status <> 'anulado'
     AND (TG_OP = 'INSERT' OR OLD.status = 'borrador' OR content_changed) THEN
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
    IF OLD.status = 'aprobado' AND content_changed THEN
      RAISE EXCEPTION 'Un reporte aprobado no se puede editar; anúlalo y crea uno nuevo.' USING ERRCODE = 'P0001';
    END IF;

    IF OLD.status = 'pendiente' AND content_changed THEN
      -- edición del solicitante: se sella en el historial sin cambiar el estado
      NEW.status_history := COALESCE(OLD.status_history, '[]'::jsonb) || jsonb_build_array(
        jsonb_build_object('status', 'pendiente', 'by', COALESCE(NULLIF(btrim(COALESCE(NEW.status_by, '')), ''), OLD.owner_name), 'at', NOW(), 'note', 'Reporte editado por el solicitante')
      );
      NEW.status_note := NULL;
    ELSE
      NEW.status_history := OLD.status_history;
      NEW.status_by      := OLD.status_by;
      NEW.status_note    := OLD.status_note;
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

CREATE OR REPLACE FUNCTION public.protect_novedades_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status NOT IN ('borrador', 'pendiente') THEN
    RAISE EXCEPTION 'Solo se pueden eliminar reportes en borrador o pendientes. Uno aprobado se anula y queda en el historial.' USING ERRCODE = 'P0001';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_novedades_delete ON public.novedades;
CREATE TRIGGER trg_novedades_delete
  BEFORE DELETE ON public.novedades
  FOR EACH ROW EXECUTE FUNCTION public.protect_novedades_delete();

NOTIFY pgrst, 'reload schema';
