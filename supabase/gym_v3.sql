-- DailyOS Gym v3.0 Supabase schema & storage bucket
-- Idempotent: safe to run standalone or re-run in Supabase SQL Editor.

-- Ensure pgcrypto is available for gen_random_uuid() (enabled by default in Supabase).
create extension if not exists pgcrypto;

-- Safely create or replace the shared updated_at trigger helper.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Normalized catalog table (exercises + routines per user, schema_version 3.0)
create table if not exists public.gym_v3_catalog (
  user_id uuid primary key references auth.users(id) on delete cascade,
  schema_version text not null default '3.0',
  ejercicios jsonb not null default '{}'::jsonb,
  rutinas jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

drop trigger if exists set_updated_at on public.gym_v3_catalog;
create trigger set_updated_at
  before update on public.gym_v3_catalog
  for each row
  execute function public.set_updated_at();

alter table public.gym_v3_catalog enable row level security;

drop policy if exists "Users can manage their own gym v3 catalog" on public.gym_v3_catalog;
create policy "Users can manage their own gym v3 catalog"
  on public.gym_v3_catalog
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 2. User runtime state (active routine, available days, mesocycle, rotation cursor, checks, alt overrides)
create table if not exists public.gym_v3_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  rutina_activa_id text not null default 'navidad-provisional-2026',
  dias_disponibles_semana integer not null default 5,
  semana_mesociclo integer not null default 1,
  fecha_inicio_mesociclo date,
  cursor_rotacion integer not null default 0,
  checked_by_date jsonb not null default '{}'::jsonb,
  alt_overrides jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

drop trigger if exists set_updated_at on public.gym_v3_state;
create trigger set_updated_at
  before update on public.gym_v3_state
  for each row
  execute function public.set_updated_at();

alter table public.gym_v3_state enable row level security;

drop policy if exists "Users can manage their own gym v3 state" on public.gym_v3_state;
create policy "Users can manage their own gym v3 state"
  on public.gym_v3_state
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Completed session log (zero weight/kg/volume fields; weights are tracked in Symmetry)
create table if not exists public.gym_v3_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fecha date not null,
  rutina_id text not null,
  sesion_id text not null,
  etiqueta_dia text not null default '',
  titulo_sesion text not null default '',
  ejercicios_checkeados jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists gym_v3_sessions_user_fecha_idx
  on public.gym_v3_sessions (user_id, fecha desc);

alter table public.gym_v3_sessions enable row level security;

drop policy if exists "Users can manage their own gym v3 sessions" on public.gym_v3_sessions;
create policy "Users can manage their own gym v3 sessions"
  on public.gym_v3_sessions
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Strict grants (never anon on private user tables)
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on table public.gym_v3_catalog to authenticated, service_role;
grant select, insert, update, delete on table public.gym_v3_state to authenticated, service_role;
grant select, insert, update, delete on table public.gym_v3_sessions to authenticated, service_role;

-- 4. Storage bucket for exercise demonstration photos (binary uploads only, max 5 MB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'gym-exercises',
  'gym-exercises',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Gym exercise images are publicly readable" on storage.objects;
create policy "Gym exercise images are publicly readable"
  on storage.objects
  for select
  to public
  using (bucket_id = 'gym-exercises');

drop policy if exists "Users can upload their own gym exercise images" on storage.objects;
create policy "Users can upload their own gym exercise images"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'gym-exercises'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can update their own gym exercise images" on storage.objects;
create policy "Users can update their own gym exercise images"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'gym-exercises'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'gym-exercises'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete their own gym exercise images" on storage.objects;
create policy "Users can delete their own gym exercise images"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'gym-exercises'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

notify pgrst, 'reload schema';
