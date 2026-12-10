-- Beyblade Hub private per-user data store.
-- Applied to Supabase project c ersthnlvcfgbbcuehtb (Home-Supply) on 2026-12-09.
-- This is intentionally isolated from the Home-Supply inventory schema.

create table if not exists public.bb_user_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default jsonb_build_object(
    'beys', '[]'::jsonb,
    'episodes', '[]'::jsonb,
    'characters', '[]'::jsonb,
    'appearances', '[]'::jsonb,
    'events', '[]'::jsonb,
    'battles', '[]'::jsonb,
    'parts', '[]'::jsonb,
    'releases', '[]'::jsonb,
    'combos', '[]'::jsonb
  ),
  updated_at timestamptz not null default now(),
  constraint bb_user_data_is_object check (jsonb_typeof(data) = 'object'),
  constraint bb_user_data_has_beys check (jsonb_typeof(data->'beys') = 'array')
);

alter table public.bb_user_data enable row level security;

revoke all on table public.bb_user_data from anon;
grant select, insert, update, delete on table public.bb_user_data to authenticated;

drop policy if exists "Users can read their own Beyblade data" on public.bb_user_data;
create policy "Users can read their own Beyblade data"
  on public.bb_user_data for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own Beyblade data" on public.bb_user_data;
create policy "Users can create their own Beyblade data"
  on public.bb_user_data for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own Beyblade data" on public.bb_user_data;
create policy "Users can update their own Beyblade data"
  on public.bb_user_data for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own Beyblade data" on public.bb_user_data;
create policy "Users can delete their own Beyblade data"
  on public.bb_user_data for delete to authenticated
  using ((select auth.uid()) = user_id);

comment on table public.bb_user_data is
  'Private Beyblade Hub application data. One JSON document per authenticated user; isolated by RLS. Separate from Home-Supply inventory tables.';
