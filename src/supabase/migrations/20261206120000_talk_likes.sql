-- Talk episode likes (additive only).
-- Stores one row per (episode, user) like. Does not touch existing voting,
-- awards, profiles, auth, follow or community objects.
--
-- Aggregate like counts are exposed exclusively through the SECURITY DEFINER
-- RPC public.get_talk_like_count(), which returns a single number and never
-- exposes individual like rows. Individual rows remain readable only by their
-- owner via RLS.

create table if not exists public.talk_likes (
  episode_id text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (episode_id, user_id)
);

create index if not exists talk_likes_episode_idx on public.talk_likes(episode_id);

alter table public.talk_likes enable row level security;

-- Table privileges: authenticated members may read their own rows and insert /
-- delete only their own rows. Writes are further restricted by RLS below.
grant select on public.talk_likes to authenticated;
grant insert on public.talk_likes to authenticated;
grant delete on public.talk_likes to authenticated;

-- RLS: a member may only ever see their own talk-like rows.
create policy talk_likes_select_own on public.talk_likes
  for select to authenticated
  using (user_id = auth.uid());

-- RLS: a member may only insert their own talk-like row.
create policy talk_likes_insert_own on public.talk_likes
  for insert to authenticated
  with check (user_id = auth.uid());

-- RLS: a member may only delete their own talk-like row.
create policy talk_likes_delete_own on public.talk_likes
  for delete to authenticated
  using (user_id = auth.uid());

-- SECURITY DEFINER RPC: aggregate like count for an episode.
-- Runs as the function owner, bypasses RLS, and returns only a count so no
-- individual like identities are exposed. Caller only supplies the episode id.
create or replace function public.get_talk_like_count(_episode_id text)
returns integer
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  select count(*)::int into v_count
  from public.talk_likes
  where episode_id = _episode_id;
  return v_count;
end;
$$;

revoke all on function public.get_talk_like_count(text) from public, authenticated;
grant execute on function public.get_talk_like_count(text) to authenticated;
