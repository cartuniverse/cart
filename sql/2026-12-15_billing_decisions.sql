-- Gestor de facturación (Admin): historial de decisiones del cliente.
-- Reemplaza la fila "FACTURADO" del Excel CUMPLIMIENTO.
-- S1 y S2 (facturadas en el Excel) viven en el código como histórico; no se insertan aquí.

create table if not exists public.billing_decisions (
  id uuid primary key default gen_random_uuid(),
  week_id text not null,            -- "S3".."S12" o el lunes ISO de la semana (2026-12-14)
  scope text not null default 'conjunta', -- 'conjunta' o el bloque: 'Montana' | 'Casa Luifer' | 'TikTok'
  decision text not null check (decision in ('facturar', 'no_facturar')),
  decided_by text not null,
  decided_at timestamptz not null default now(),
  note text
);

-- Una semana no puede facturarse dos veces en el mismo alcance.
create unique index if not exists billing_decisions_once
  on public.billing_decisions (week_id, scope)
  where decision = 'facturar';

alter table public.billing_decisions enable row level security;

-- Admin y director (David) pueden leer; solo admin registra decisiones.
-- Ajusta la condición si el rol vive en otra tabla o columna.
create policy "billing_decisions_admin_select" on public.billing_decisions
  for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin', 'director_area')));

create policy "billing_decisions_admin_insert" on public.billing_decisions
  for insert to authenticated
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

-- Sin update ni delete: el historial no se edita.

alter publication supabase_realtime add table public.billing_decisions;
