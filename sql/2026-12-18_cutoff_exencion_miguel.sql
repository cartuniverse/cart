-- 1) El contenido atrasado nunca se bloquea.
-- 2) Miguel queda exento del cierre de las 6:00 p. m. (puede registrar cualquier día no futuro).
-- Ejecutar una vez en el SQL Editor de Supabase.
drop trigger if exists late_design_logs_cutoff on public.late_design_logs;

create or replace function public.enforce_designer_cutoff()
returns trigger
language plpgsql
as $$
declare
  now_bog timestamp := now() at time zone 'America/Bogota';
begin
  -- Exento: Miguel
  if new.designer_id = '7ac48bdf-277f-4324-b9e0-934756830dff' then
    if new.date > now_bog::date then
      raise exception 'No se pueden registrar días futuros.' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if new.date <> now_bog::date or now_bog::time >= time '18:00' then
    raise exception 'El día se cerró a las 6:00 p. m.: el contenido pendiente se entrega el siguiente día hábil como contenido atrasado.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Si ya se había ejecutado la recuperación como atrasado, se elimina para no duplicar.
delete from public.late_design_logs where designer_id = '7ac48bdf-277f-4324-b9e0-934756830dff';
