-- DailyOS Gamification RPG schema (Phase 1 + Phase 2: Physical + Phase 3: Academic, IOAI & Library)
-- Idempotent migration: safe to run repeatedly in the Supabase SQL Editor.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. RPG Profiles
create table if not exists public.rpg_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  credits_balance integer not null default 0,
  weekly_quota integer not null default 180,
  quota_streak integer not null default 0,
  is_debtor boolean not null default false,
  free_balance numeric(10, 2) not null default 0,
  free_cap numeric(10, 2) not null default 20,
  interrail_vault numeric(10, 2) not null default 65,
  interrail_goal numeric(10, 2) not null default 850,
  interrail_target_date date not null default '2027-07-01',
  physical_battery integer not null default 85,
  mental_battery integer not null default 85,
  last_closed_week_key text null,
  last_seen_rank text null,
  chess_com_username text null,
  lichess_username text null,
  chess_snapshot jsonb not null default '{}'::jsonb,
  seeded_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.rpg_profiles
  add column if not exists last_seen_rank text;
alter table public.rpg_profiles
  add column if not exists chess_com_username text;
alter table public.rpg_profiles
  add column if not exists lichess_username text;
alter table public.rpg_profiles
  add column if not exists chess_snapshot jsonb not null default '{}'::jsonb;

drop trigger if exists set_updated_at_rpg_profiles on public.rpg_profiles;
create trigger set_updated_at_rpg_profiles
  before update on public.rpg_profiles
  for each row
  execute function public.set_updated_at();

alter table public.rpg_profiles enable row level security;

drop policy if exists "Users can manage their own rpg_profiles" on public.rpg_profiles;
create policy "Users can manage their own rpg_profiles"
  on public.rpg_profiles
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 2. Daily Check-ins
create table if not exists public.rpg_daily_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  sleep_hours numeric(4, 2) null,
  body_state text null check (body_state in ('fresh', 'loaded', 'injured')),
  injured_zones jsonb not null default '[]'::jsonb,
  physical_battery integer not null default 85,
  mental_battery integer not null default 85,
  social_minutes integer not null default 0,
  social_burned_credits integer not null default 0,
  gaming_hours numeric(4, 2) not null default 0,
  reading_done boolean not null default false,
  day_type text null check (day_type in ('gym', 'club', 'rest', 'mobility', 'mixed')),
  micro_mission_done boolean not null default false,
  night_closed boolean not null default false,
  discipline_score integer null,
  notes text not null default '',
  updated_at timestamptz not null default now(),
  unique (user_id, date)
);

drop trigger if exists set_updated_at_rpg_daily_checkins on public.rpg_daily_checkins;
create trigger set_updated_at_rpg_daily_checkins
  before update on public.rpg_daily_checkins
  for each row
  execute function public.set_updated_at();

create index if not exists idx_rpg_daily_checkins_user_date
  on public.rpg_daily_checkins (user_id, date desc);

alter table public.rpg_daily_checkins enable row level security;

drop policy if exists "Users can manage their own rpg_daily_checkins" on public.rpg_daily_checkins;
create policy "Users can manage their own rpg_daily_checkins"
  on public.rpg_daily_checkins
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Credit Ledger
create table if not exists public.rpg_credit_ledger (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  date date not null,
  amount integer not null,
  kind text not null check (
    kind in (
      'earn',
      'spend',
      'quota_close',
      'social_leak',
      'gaming',
      'reading',
      'collateral',
      'comeback',
      'adjustment',
      'gym_session',
      'micro_mission',
      'club_gam',
      'boss_mastery',
      'exam_settlement',
      'ioai_deliverable',
      'reading_note',
      'mental_math',
      'typing',
      'chess_training'
    )
  ),
  label text not null,
  meta jsonb not null default '{}'::jsonb
);

alter table public.rpg_credit_ledger
  drop constraint if exists rpg_credit_ledger_kind_check;
alter table public.rpg_credit_ledger
  add constraint rpg_credit_ledger_kind_check check (
    kind in (
      'earn',
      'spend',
      'quota_close',
      'social_leak',
      'gaming',
      'reading',
      'collateral',
      'comeback',
      'adjustment',
      'gym_session',
      'micro_mission',
      'club_gam',
      'boss_mastery',
      'exam_settlement',
      'ioai_deliverable',
      'reading_note',
      'mental_math',
      'typing',
      'chess_training'
    )
  );

create index if not exists idx_rpg_credit_ledger_user_date
  on public.rpg_credit_ledger (user_id, date desc, created_at desc);

alter table public.rpg_credit_ledger enable row level security;

drop policy if exists "Users can manage their own rpg_credit_ledger" on public.rpg_credit_ledger;
create policy "Users can manage their own rpg_credit_ledger"
  on public.rpg_credit_ledger
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Gem Transactions (EUR)
create table if not exists public.rpg_gem_transactions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  date date not null,
  amount numeric(10, 2) not null,
  category text not null check (
    category in ('referee', 'allowance', 'gift', 'outing', 'expense', 'other')
  ),
  to_free numeric(10, 2) not null default 0,
  to_vault numeric(10, 2) not null default 0,
  note text not null default ''
);

create index if not exists idx_rpg_gem_transactions_user_date
  on public.rpg_gem_transactions (user_id, date desc, created_at desc);

alter table public.rpg_gem_transactions enable row level security;

drop policy if exists "Users can manage their own rpg_gem_transactions" on public.rpg_gem_transactions;
create policy "Users can manage their own rpg_gem_transactions"
  on public.rpg_gem_transactions
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. Weekly Cycles
create table if not exists public.rpg_weekly_cycles (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  week_key text not null,
  closed_at timestamptz not null default now(),
  quota integer not null,
  balance_before integer not null,
  collateral_used integer not null default 0,
  balance_after integer not null,
  rollover_kept integer not null default 0,
  expired_surplus integer not null default 0,
  passed boolean not null,
  streak_after integer not null,
  unique (user_id, week_key)
);

create index if not exists idx_rpg_weekly_cycles_user_closed
  on public.rpg_weekly_cycles (user_id, closed_at desc);

alter table public.rpg_weekly_cycles enable row level security;

drop policy if exists "Users can manage their own rpg_weekly_cycles" on public.rpg_weekly_cycles;
create policy "Users can manage their own rpg_weekly_cycles"
  on public.rpg_weekly_cycles
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 6. Comeback Contracts
create table if not exists public.rpg_comebacks (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('quota', 'exam')),
  status text not null check (status in ('active', 'completed', 'failed')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  clean_days_logged integer not null default 0,
  clean_dates jsonb not null default '[]'::jsonb,
  exam_id text null,
  mistakes jsonb not null default '[]'::jsonb,
  redone_exercise boolean not null default false,
  resolved_at timestamptz null
);

create index if not exists idx_rpg_comebacks_user_status
  on public.rpg_comebacks (user_id, status, created_at desc);

alter table public.rpg_comebacks enable row level security;

drop policy if exists "Users can manage their own rpg_comebacks" on public.rpg_comebacks;
create policy "Users can manage their own rpg_comebacks"
  on public.rpg_comebacks
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 7. Academic Subjects
create table if not exists public.rpg_academic_subjects (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  slug text not null,
  name text not null,
  eval1_grade numeric(4, 2) not null,
  current_grade numeric(4, 2) not null,
  is_boss boolean not null default false,
  eval_weights jsonb not null default '{}'::jsonb,
  unique (user_id, slug)
);

alter table public.rpg_academic_subjects
  add column if not exists eval_weights jsonb not null default '{}'::jsonb;

alter table public.rpg_academic_subjects enable row level security;

drop policy if exists "Users can manage their own rpg_academic_subjects" on public.rpg_academic_subjects;
create policy "Users can manage their own rpg_academic_subjects"
  on public.rpg_academic_subjects
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 8. Exams
create table if not exists public.rpg_exams (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_slug text not null,
  title text not null,
  exam_date date not null,
  frozen_credits integer not null default 0,
  used_as_quota_collateral integer not null default 0,
  grade numeric(4, 2) null,
  settled_at timestamptz null,
  risk_tag text null,
  eval_term smallint not null default 2,
  category_id text null,
  category_name text null,
  weight_override_pct numeric(5, 2) null,
  settled_credit_delta integer null
);

alter table public.rpg_exams
  add column if not exists eval_term smallint not null default 2;
alter table public.rpg_exams
  add column if not exists category_id text null;
alter table public.rpg_exams
  add column if not exists category_name text null;
alter table public.rpg_exams
  add column if not exists weight_override_pct numeric(5, 2) null;
alter table public.rpg_exams
  add column if not exists settled_credit_delta integer null;

create index if not exists idx_rpg_exams_user_date
  on public.rpg_exams (user_id, exam_date asc);

alter table public.rpg_exams enable row level security;

drop policy if exists "Users can manage their own rpg_exams" on public.rpg_exams;
create policy "Users can manage their own rpg_exams"
  on public.rpg_exams
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 9. Skill Nodes (GAM & IOAI)
create table if not exists public.rpg_skill_nodes (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  tree text not null check (tree in ('gam', 'ioai')),
  branch text not null,
  slug text not null,
  title text not null,
  level integer not null default 0 check (level between 0 and 3),
  is_weak_point boolean not null default false,
  is_monthly_boss boolean not null default false,
  mastered_reward_claimed boolean not null default false,
  metric_note text not null default '',
  unique (user_id, slug)
);

alter table public.rpg_skill_nodes
  add column if not exists mastered_reward_claimed boolean not null default false;

create index if not exists idx_rpg_skill_nodes_user_tree
  on public.rpg_skill_nodes (user_id, tree, branch);

alter table public.rpg_skill_nodes enable row level security;

drop policy if exists "Users can manage their own rpg_skill_nodes" on public.rpg_skill_nodes;
create policy "Users can manage their own rpg_skill_nodes"
  on public.rpg_skill_nodes
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 10. Gym Exercises (Phase 2: Physical)
create table if not exists public.rpg_gym_exercises (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  slug text not null,
  name text not null,
  tier text not null check (tier in ('S', 'A', 'B')),
  metric_type text not null check (metric_type in ('WEIGHT_REPS', 'CLEAN_REPS', 'SECONDS', 'CM')),
  affected_zones jsonb not null default '[]'::jsonb,
  default_rest_sec integer not null default 90,
  pr_weight_kg numeric(6, 2) null,
  pr_reps integer null,
  pr_seconds numeric(7, 2) null,
  pr_cm numeric(6, 2) null,
  pr_display text not null default '—',
  is_custom boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (user_id, slug)
);

drop trigger if exists set_updated_at_rpg_gym_exercises on public.rpg_gym_exercises;
create trigger set_updated_at_rpg_gym_exercises
  before update on public.rpg_gym_exercises
  for each row
  execute function public.set_updated_at();

alter table public.rpg_gym_exercises enable row level security;

drop policy if exists "Users can manage their own rpg_gym_exercises" on public.rpg_gym_exercises;
create policy "Users can manage their own rpg_gym_exercises"
  on public.rpg_gym_exercises
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 11. Gym Sessions (Phase 2: Physical)
create table if not exists public.rpg_gym_sessions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  started_at timestamptz not null,
  finished_at timestamptz not null,
  is_fourth_optional_day boolean not null default false,
  entries jsonb not null default '[]'::jsonb,
  base_credits integer not null default 20,
  tier_credits numeric(6, 2) not null default 0,
  pr_credits integer not null default 0,
  optional_day_bonus integer not null default 0,
  total_credits integer not null default 0,
  notes text not null default ''
);

create index if not exists idx_rpg_gym_sessions_user_date
  on public.rpg_gym_sessions (user_id, date desc);

alter table public.rpg_gym_sessions enable row level security;

drop policy if exists "Users can manage their own rpg_gym_sessions" on public.rpg_gym_sessions;
create policy "Users can manage their own rpg_gym_sessions"
  on public.rpg_gym_sessions
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 12. Club GAM Sessions (Phase 2: Physical)
create table if not exists public.rpg_club_sessions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  created_at timestamptz not null default now(),
  node_ids jsonb not null default '[]'::jsonb,
  weak_point_node_ids jsonb not null default '[]'::jsonb,
  base_credits integer not null default 30,
  weak_point_bonus integer not null default 0,
  total_credits integer not null default 0,
  notes text not null default ''
);

create index if not exists idx_rpg_club_sessions_user_date
  on public.rpg_club_sessions (user_id, date desc);

alter table public.rpg_club_sessions enable row level security;

drop policy if exists "Users can manage their own rpg_club_sessions" on public.rpg_club_sessions;
create policy "Users can manage their own rpg_club_sessions"
  on public.rpg_club_sessions
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 13. IOAI Deliverables (Phase 3: Academic, IOAI & Library)
create table if not exists public.rpg_ioai_deliverables (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  external_id text null,
  date date not null,
  created_at timestamptz not null default now(),
  title text not null,
  node_id text null,
  metric_obtained text not null,
  link_url text not null default '',
  duration_minutes integer not null default 0,
  difficulty text not null check (difficulty in ('standard', 'hard', 'olympiad')),
  credits_awarded integer not null,
  notes text not null default '',
  unique (user_id, external_id)
);

create index if not exists idx_rpg_ioai_deliverables_user_date
  on public.rpg_ioai_deliverables (user_id, date desc);

alter table public.rpg_ioai_deliverables enable row level security;

drop policy if exists "Users can manage their own rpg_ioai_deliverables" on public.rpg_ioai_deliverables;
create policy "Users can manage their own rpg_ioai_deliverables"
  on public.rpg_ioai_deliverables
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 14. Ebooks Library (Phase 3: Academic, IOAI & Library)
create table if not exists public.rpg_ebooks (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  author text not null default '',
  category text not null check (category in ('philosophy', 'ethics', 'personal_development', 'other')),
  progress_percent integer not null default 0 check (progress_percent between 0 and 100),
  status text not null default 'reading' check (status in ('reading', 'completed', 'queued')),
  started_at date null,
  completed_at date null,
  updated_at timestamptz not null default now()
);

drop trigger if exists set_updated_at_rpg_ebooks on public.rpg_ebooks;
create trigger set_updated_at_rpg_ebooks
  before update on public.rpg_ebooks
  for each row
  execute function public.set_updated_at();

create index if not exists idx_rpg_ebooks_user_updated
  on public.rpg_ebooks (user_id, updated_at desc);

alter table public.rpg_ebooks enable row level security;

drop policy if exists "Users can manage their own rpg_ebooks" on public.rpg_ebooks;
create policy "Users can manage their own rpg_ebooks"
  on public.rpg_ebooks
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 15. Reading Notes (Phase 3: Academic, IOAI & Library)
create table if not exists public.rpg_reading_notes (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  ebook_id text not null,
  date date not null,
  created_at timestamptz not null default now(),
  chapter_label text not null default '',
  author_idea text not null,
  why_defended text not null,
  example_connection text not null,
  credits_awarded integer not null default 6
);

create index if not exists idx_rpg_reading_notes_user_created
  on public.rpg_reading_notes (user_id, created_at desc);

alter table public.rpg_reading_notes enable row level security;

drop policy if exists "Users can manage their own rpg_reading_notes" on public.rpg_reading_notes;
create policy "Users can manage their own rpg_reading_notes"
  on public.rpg_reading_notes
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 16. Mental Math Sessions (Zetamac)
create table if not exists public.rpg_mental_math_sessions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  created_at timestamptz not null default now(),
  duration_sec integer not null default 120,
  score integer not null,
  mistakes integer not null default 0,
  accuracy numeric(5, 2) not null default 100,
  config jsonb not null default '{}'::jsonb,
  credits_awarded integer not null default 0
);

create index if not exists idx_rpg_mental_math_sessions_user_created
  on public.rpg_mental_math_sessions (user_id, created_at desc);

alter table public.rpg_mental_math_sessions enable row level security;

drop policy if exists "Users can manage their own rpg_mental_math_sessions" on public.rpg_mental_math_sessions;
create policy "Users can manage their own rpg_mental_math_sessions"
  on public.rpg_mental_math_sessions
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 17. Chess Training Sessions (Puzzles, Analysis, Rapid Study, Coordinates, Endgames)
create table if not exists public.rpg_chess_sessions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('puzzles', 'analysis', 'rapid_study', 'coordinates', 'endgames')),
  platform text not null check (platform in ('chess_com', 'lichess', 'both', 'dojo')),
  puzzles_solved integer not null default 0,
  notes text not null default '',
  credits_awarded integer not null default 0
);

alter table public.rpg_chess_sessions
  drop constraint if exists rpg_chess_sessions_kind_check;
alter table public.rpg_chess_sessions
  add constraint rpg_chess_sessions_kind_check check (
    kind in ('puzzles', 'analysis', 'rapid_study', 'coordinates', 'endgames')
  );

alter table public.rpg_chess_sessions
  drop constraint if exists rpg_chess_sessions_platform_check;
alter table public.rpg_chess_sessions
  add constraint rpg_chess_sessions_platform_check check (
    platform in ('chess_com', 'lichess', 'both', 'dojo')
  );

create index if not exists idx_rpg_chess_sessions_user_created
  on public.rpg_chess_sessions (user_id, created_at desc);

alter table public.rpg_chess_sessions enable row level security;

drop policy if exists "Users can manage their own rpg_chess_sessions" on public.rpg_chess_sessions;
create policy "Users can manage their own rpg_chess_sessions"
  on public.rpg_chess_sessions
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 18. Custom Shop Rewards
create table if not exists public.rpg_shop_rewards (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  cost_credits integer not null check (cost_credits > 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_rpg_shop_rewards_user_created
  on public.rpg_shop_rewards (user_id, created_at desc);

alter table public.rpg_shop_rewards enable row level security;

drop policy if exists "Users can manage their own rpg_shop_rewards" on public.rpg_shop_rewards;
create policy "Users can manage their own rpg_shop_rewards"
  on public.rpg_shop_rewards
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Grants
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_profiles to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_daily_checkins to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_credit_ledger to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_gem_transactions to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_weekly_cycles to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_comebacks to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_academic_subjects to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_exams to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_skill_nodes to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_gym_exercises to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_gym_sessions to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_club_sessions to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_ioai_deliverables to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_ebooks to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_reading_notes to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_mental_math_sessions to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_chess_sessions to authenticated, service_role;
grant select, insert, update, delete on table public.rpg_shop_rewards to authenticated, service_role;

notify pgrst, 'reload schema';
