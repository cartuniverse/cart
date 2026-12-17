-- Regla de cierre de las 6:00 p. m. (hora Bogotá) y contenido atrasado de los diseñadores.
--
-- Por qué: todo el contenido del día se publica de 6:30 a 7:30 p. m. Si un diseñador adjunta después
-- de las 6, Lizz lo publica al día siguiente y su contador queda en un día distinto al de las capturas.
-- Ahora lo que no se entregó a tiempo se entrega el siguiente día hábil como "contenido atrasado",
-- con la estructura del día original, y cuenta (para Lizz y para facturación) el día en que se entrega.

-- 1. Tabla de contenido atrasado: una fila por diseñador y día de entrega.
create table if not exists public.late_design_logs (
  id text primary key,                 -- late-<delivered_date>-<designer_id>
  delivered_date date not null,        -- día en que se entrega (y Lizz publica)
  original_date date not null,         -- día del plan al que pertenece
  designer_id text not null,
  designer_name text not null default '',
  format_cl_historias int not null default 0,
  format_cl_movimiento int not null default 0,
  format_cl_post int not null default 0,
  format_cl_historia_producto int not null default 0,
  format_cl_historia_interactiva int not null default 0,
  format_mt_historias int not null default 0,
  format_mt_carruseles int not null default 0,
  notes_cl_historias text not null default '',
  notes_cl_movimiento text not null default '',
  notes_cl_post text not null default '',
  notes_cl_historia_producto text not null default '',
  notes_cl_historia_interactiva text not null default '',
  notes_mt_historias text not null default '',
  notes_mt_carruseles text not null default '',
  updated_at timestamptz not null default now(),
  unique (delivered_date, designer_id),
  check (original_date < delivered_date)
);

alter table public.late_design_logs enable row level security;

-- Mismo acceso que daily_design_logs: usuarios autenticados leen; escriben los autenticados
-- (la app valida el diseñador). Ajusta si daily_design_logs tiene policies más estrictas.
create policy "late_design_logs_select" on public.late_design_logs
  for select to authenticated using (true);
create policy "late_design_logs_insert" on public.late_design_logs
  for insert to authenticated with check (true);
create policy "late_design_logs_update" on public.late_design_logs
  for update to authenticated using (true) with check (true);

alter publication supabase_realtime add table public.late_design_logs;

-- 2. Cierre de las 6:00 p. m. en la base de datos (no solo en la app).
create or replace function public.enforce_designer_cutoff()
returns trigger
language plpgsql
as $$
declare
  now_bog timestamp := now() at time zone 'America/Bogota';
  day_col date;
begin
  if tg_table_name = 'late_design_logs' then
    day_col := new.delivered_date;
  else
    day_col := new.date;
  end if;
  if day_col <> now_bog::date or now_bog::time >= time '18:00' then
    raise exception 'El día se cerró a las 6:00 p. m.: el contenido pendiente se entrega el siguiente día hábil como contenido atrasado.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists daily_design_logs_cutoff on public.daily_design_logs;
create trigger daily_design_logs_cutoff
  before insert or update on public.daily_design_logs
  for each row execute function public.enforce_designer_cutoff();

drop trigger if exists late_design_logs_cutoff on public.late_design_logs;
create trigger late_design_logs_cutoff
  before insert or update on public.late_design_logs
  for each row execute function public.enforce_designer_cutoff();
