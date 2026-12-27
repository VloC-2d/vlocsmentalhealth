-- DailyOS Supabase Cloud Sync schema
-- Run once in the Supabase SQL Editor for your project.

create table if not exists public.user_documents (
  user_id uuid not null references auth.users(id) on delete cascade,
  doc_key text not null check (
    doc_key in (
      'schedule',
      'tasks',
      'habits',
      'calendar',
      'finances',
      'wishlist',
      'quick-notes',
      'learning-progress',
      'workouts',
      'subject-notes',
      'projects',
      'typing',
      'olympiad-drills',
      'whiteboard',
      'gamification',
      'pau-exercises',
      'dihedral-scenes',
      'study-notes',
      'custom-olympiads',
      'electronics-course'
    )
  ),
  kind text not null check (kind in ('json', 'text')),
  content jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, doc_key)
);

alter table public.user_documents
  drop constraint if exists user_documents_doc_key_check;

alter table public.user_documents
  add constraint user_documents_doc_key_check check (
    doc_key in (
      'schedule',
      'tasks',
      'habits',
      'calendar',
      'finances',
      'wishlist',
      'quick-notes',
      'learning-progress',
      'workouts',
      'subject-notes',
      'projects',
      'typing',
      'olympiad-drills',
      'whiteboard',
      'gamification',
      'pau-exercises',
      'dihedral-scenes',
      'study-notes',
      'custom-olympiads',
      'electronics-course'
    )
  );

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_updated_at on public.user_documents;
create trigger set_updated_at
  before update on public.user_documents
  for each row
  execute function public.set_updated_at();

alter table public.user_documents enable row level security;

drop policy if exists "Users can manage their own documents" on public.user_documents;
create policy "Users can manage their own documents"
  on public.user_documents
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on table public.user_documents to authenticated, service_role;

notify pgrst, 'reload schema';

