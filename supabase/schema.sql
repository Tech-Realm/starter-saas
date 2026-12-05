-- Run once in the Supabase SQL editor when you go live with SUPABASE_URL + SUPABASE_ANON_KEY.
-- The local mock needs none of this.
create table if not exists public.generations (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  prompt text not null,
  output text not null,
  created_at timestamptz not null default now()
);
alter table public.generations enable row level security;
create policy "own rows: read" on public.generations for select using (auth.uid() = user_id);
create policy "own rows: insert" on public.generations for insert with check (auth.uid() = user_id);
