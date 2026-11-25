-- Community Phase 1 (additive only)
-- Does not touch existing voting, awards, profiles, auth, follow workflow or TOTY objects.
-- All FKs to public.profiles use ON DELETE SET NULL (nullable columns) or ON DELETE CASCADE
-- (dependent rows only) so account deletion preserves Community history instead of cascading it
-- away, and account deletion is never blocked by historical Community rows.
--
-- Execution-role note: this migration is ordered before 20261113160000_profile_directory.sql
-- (which defines private.is_approved and public.follow_requests). The helper functions below are
-- plpgsql SECURITY DEFINER bodies whose references to private.is_approved / public.follow_requests
-- are resolved at execution time (after all migrations have applied), not at DDL time.

create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references public.profiles(id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  is_private boolean not null default false,
  repost_of uuid references public.community_posts(id) on delete set null,
  quote_of uuid references public.community_posts(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists community_posts_author_created_idx on public.community_posts(author_id, created_at desc);
create index if not exists community_posts_created_idx on public.community_posts(created_at desc);

create table if not exists public.post_likes (
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.post_reactions (
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 10),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  parent_id uuid,
  author_id uuid references public.profiles(id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint post_comments_not_self check (parent_id <> id),
  constraint post_comments_parent_same_post_fk foreign key (post_id, parent_id) references public.post_comments(post_id, id) on delete cascade,
  constraint post_comments_unique_post_id_id unique (post_id, id)
);
create index if not exists post_comments_post_created_idx on public.post_comments(post_id, created_at);

create table if not exists public.bookmarks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.community_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null unique references public.community_posts(id) on delete cascade,
  question text not null check (char_length(question) between 1 and 500),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null check (expires_at <= created_at + interval '7 days')
);

create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 200),
  position int not null check (position between 1 and 6),
  unique (poll_id, position),
  unique (poll_id, id)
);

create table if not exists public.poll_votes (
  poll_id uuid not null references public.polls(id) on delete cascade,
  option_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id),
  foreign key (poll_id, option_id) references public.poll_options(poll_id, id) on delete cascade
);

create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references public.profiles(id) on delete set null,
  body text not null check (char_length(body) between 1 and 500),
  is_private boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  deleted_at timestamptz
);
create index if not exists stories_author_expires_idx on public.stories(author_id, expires_at);
create index if not exists stories_expires_idx on public.stories(expires_at);

create table if not exists public.story_views (
  story_id uuid not null references public.stories(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (story_id, viewer_id)
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_low uuid references public.profiles(id) on delete set null,
  user_high uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  constraint conversations_canonical_order check (
    (user_low is null) or (user_high is null) or (user_low < user_high)
  ),
  unique (user_low, user_high)
);
-- Canonical uniqueness for ACTIVE conversations only (both participant IDs non-null).
-- Historical rows (one side NULL after account deletion) are intentionally NOT constrained by this
-- partial index, so a surviving participant can retain many historical conversations with different
-- deleted counterparts without unique-index conflicts and without those rows being merged/deleted.
create unique index if not exists conversations_canonical_pair_idx
  on public.conversations(user_low, user_high)
  where user_low is not null and user_high is not null;

create table if not exists public.conversation_participants (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  archived_at timestamptz,
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_for_everyone_at timestamptz
);
create index if not exists messages_conversation_created_idx on public.messages(conversation_id, created_at);

create table if not exists public.message_hidden_for (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  hidden_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 10),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  type text not null,
  entity_type text not null,
  entity_id uuid not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  dedupe_key text unique,
  constraint notifications_type_check check (
    type in ('like','reaction','comment','reply','mention','post','story','message','poll','follow','system')
  ),
  constraint notifications_entity_type_check check (
    entity_type in ('post','comment','message','poll','story','conversation','profile')
  )
);
create index if not exists notifications_recipient_created_idx on public.notifications(recipient_id, created_at desc);

create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_no_self check (blocker_id <> blocked_id)
);

create table if not exists public.mentions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references public.community_posts(id) on delete cascade,
  comment_id uuid references public.post_comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint mentions_exactly_one_target check ((post_id is null) <> (comment_id is null))
);

create table if not exists public.hashtags (
  id uuid primary key default gen_random_uuid(),
  tag text not null unique
);

create table if not exists public.post_hashtags (
  post_id uuid not null references public.community_posts(id) on delete cascade,
  hashtag_id uuid not null references public.hashtags(id) on delete cascade,
  primary key (post_id, hashtag_id)
);

-- RLS enable on every Community table.
alter table public.community_posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_reactions enable row level security;
alter table public.post_comments enable row level security;
alter table public.bookmarks enable row level security;
alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;
alter table public.stories enable row level security;
alter table public.story_views enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_participants enable row level security;
alter table public.messages enable row level security;
alter table public.message_hidden_for enable row level security;
alter table public.message_reactions enable row level security;
alter table public.notifications enable row level security;
alter table public.user_blocks enable row level security;
alter table public.mentions enable row level security;
alter table public.hashtags enable row level security;
alter table public.post_hashtags enable row level security;

-- Community-local approval helper.
-- Delegates to the existing private.is_approved helper (preserves its admin bypass and
-- voter_approvals source of truth; no duplicated logic). Defined plpgsql/SECURITY DEFINER so the
-- reference to private.is_approved resolves at execution time, after all migrations have applied.
-- Caller-locked: only the caller's own user id (or an admin) may be probed. Prevents authenticated
-- callers from enumerating another user's approval status through this helper.
create or replace function public.is_community_member(_user_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if _user_id is not distinct from auth.uid()
     or private.has_role(auth.uid(), 'admin'::public.app_role) then
    return private.is_approved(_user_id);
  end if;
  return false;
end;
$$;
revoke all on function public.is_community_member(uuid) from public;
grant execute on function public.is_community_member(uuid) to authenticated, service_role;

-- Private-profile visibility helper.
-- Viewer may see an owner's private content when the viewer is the owner, or is an approved
-- follower of the owner (public.follow_requests status 'approved'). Returns false for NULL inputs.
-- Defined plpgsql/SECURITY DEFINER so the reference to public.follow_requests resolves at
-- execution time, after all migrations have applied.
-- Caller-locked: only the caller's own viewer id (or an admin) may be probed. Prevents
-- authenticated callers from enumerating another user's private follow relationships.
create or replace function public.can_view_private_profile(viewer_id uuid, owner_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if viewer_id is null or owner_id is null then
    return false;
  end if;
  if viewer_id is not distinct from auth.uid()
     or private.has_role(auth.uid(), 'admin'::public.app_role) then
    if viewer_id = owner_id then
      return true;
    end if;
    return exists (
      select 1 from public.follow_requests fr
      where fr.follower_id = viewer_id
        and fr.followee_id = owner_id
        and fr.status = 'approved'::public.follow_request_status
    );
  end if;
  return false;
end;
$$;
revoke all on function public.can_view_private_profile(uuid, uuid) from public;
grant execute on function public.can_view_private_profile(uuid, uuid) to authenticated, service_role;

-- Table privileges (Community tables only; existing tables untouched).
-- No INSERT/UPDATE/DELETE is granted to authenticated on Community tables: writes go through
-- the authorised SECURITY DEFINER RPCs (which run as the function owner). SELECT is granted so
-- RLS can filter reads.
do $$
declare
  t text;
begin
  for t in (
    select tablename from pg_tables where schemaname = 'public'
      and tablename like any (array[
        'community_posts','post_likes','post_reactions','post_comments','bookmarks',
        'polls','poll_options','poll_votes','stories','story_views',
        'conversations','conversation_participants','messages','message_hidden_for',
        'message_reactions','notifications','user_blocks','mentions','hashtags','post_hashtags'
      ])
  ) loop
    execute format('revoke all on public.%I from anon, public, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- Helper: is a given viewer allowed to see a (possibly private) post? Used by both RLS policies
-- and trusted RPCs so private-content visibility is defined in exactly one place.
create or replace function public.can_view_post(viewer_id uuid, post_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_is_private boolean;
  v_author_id uuid;
  v_deleted_at timestamptz;
begin
  select cp.is_private, cp.author_id, cp.deleted_at
  into v_is_private, v_author_id, v_deleted_at
  from public.community_posts cp where cp.id = post_id;
  if not found then
    return false;
  end if;
  if v_deleted_at is not null then
    return false;
  end if;
  if not v_is_private then
    return true;
  end if;
  return public.can_view_private_profile(viewer_id, v_author_id);
end;
$$;
revoke all on function public.can_view_post(uuid, uuid) from public;
grant execute on function public.can_view_post(uuid, uuid) to authenticated, service_role;

-- Helper: is a given viewer allowed to see a (possibly private, non-expired) story?
-- Operates on public.stories (not public.community_posts). Caller-locked: only the caller's own
-- viewer id (or an admin) may be probed, preventing authenticated callers from enumerating another
-- user's story visibility or private follow relationships.
create or replace function public.can_view_story(viewer_id uuid, story_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_is_private boolean;
  v_author_id uuid;
  v_deleted_at timestamptz;
  v_expires_at timestamptz;
begin
  -- Caller-lock: only the caller's own viewer id (or an admin) may be probed.
  if viewer_id is not distinct from auth.uid()
     or private.has_role(auth.uid(), 'admin'::public.app_role) then
    select s.is_private, s.author_id, s.deleted_at, s.expires_at
    into v_is_private, v_author_id, v_deleted_at, v_expires_at
    from public.stories s where s.id = story_id;
    if not found then
      return false;
    end if;
    if v_deleted_at is not null or v_expires_at <= now() then
      return false;
    end if;
    if not v_is_private then
      return true;
    end if;
    return public.can_view_private_profile(viewer_id, v_author_id);
  end if;
  return false;
end;
$$;
revoke all on function public.can_view_story(uuid, uuid) from public;
grant execute on function public.can_view_story(uuid, uuid) to authenticated, service_role;

-- RLS policies — posts (approved membership; private posts only to owner/accepted followers;
-- reposts/quotes expose only the reposting post's own body, never the original's content).
create policy community_posts_select on public.community_posts
  for select to authenticated
  using (
    public.is_community_member(auth.uid())
    and deleted_at is null
    and public.can_view_post(auth.uid(), id)
  );
create policy community_posts_insert on public.community_posts
  for insert to authenticated
  with check (author_id = auth.uid() and public.is_community_member(auth.uid()));
create policy community_posts_update on public.community_posts
  for update to authenticated
  using (author_id = auth.uid() and public.is_community_member(auth.uid()))
  with check (author_id = auth.uid() and public.is_community_member(auth.uid()));
create policy community_posts_delete on public.community_posts
  for delete to authenticated
  using (author_id = auth.uid() and public.is_community_member(auth.uid()));

-- RLS policies — likes (ownership + approval on every write).
create policy post_likes_select on public.post_likes for select to authenticated
  using (public.is_community_member(auth.uid()) and user_id = auth.uid());
create policy post_likes_insert on public.post_likes for insert to authenticated
  with check (user_id = auth.uid() and public.is_community_member(auth.uid()));
create policy post_likes_delete on public.post_likes for delete to authenticated
  using (user_id = auth.uid() and public.is_community_member(auth.uid()));

-- RLS policies — post reactions (one active emoji per user per post; ownership + approval).
create policy post_reactions_select on public.post_reactions for select to authenticated
  using (public.is_community_member(auth.uid()) and user_id = auth.uid());
create policy post_reactions_insert on public.post_reactions for insert to authenticated
  with check (user_id = auth.uid() and public.is_community_member(auth.uid()));
create policy post_reactions_update on public.post_reactions for update to authenticated
  using (user_id = auth.uid() and public.is_community_member(auth.uid()))
  with check (user_id = auth.uid() and public.is_community_member(auth.uid()));
create policy post_reactions_delete on public.post_reactions for delete to authenticated
  using (user_id = auth.uid() and public.is_community_member(auth.uid()));

-- RLS policies — bookmarks (ownership + approval).
create policy bookmarks_select on public.bookmarks for select to authenticated
  using (user_id = auth.uid() and public.is_community_member(auth.uid()));
create policy bookmarks_insert on public.bookmarks for insert to authenticated
  with check (user_id = auth.uid() and public.is_community_member(auth.uid()));
create policy bookmarks_delete on public.bookmarks for delete to authenticated
  using (user_id = auth.uid() and public.is_community_member(auth.uid()));

-- RLS policies — comments (ownership + same post + approval on every write; private-post gating).
create policy post_comments_select on public.post_comments for select to authenticated
  using (
    public.is_community_member(auth.uid())
    and deleted_at is null
    and public.can_view_post(auth.uid(), post_id)
  );
create policy post_comments_insert on public.post_comments for insert to authenticated
  with check (author_id = auth.uid() and public.is_community_member(auth.uid()));
create policy post_comments_update on public.post_comments for update to authenticated
  using (author_id = auth.uid() and public.is_community_member(auth.uid()))
  with check (author_id = auth.uid() and public.is_community_member(auth.uid()));
create policy post_comments_delete on public.post_comments for delete to authenticated
  using (author_id = auth.uid() and public.is_community_member(auth.uid()));

-- RLS policies — polls (approval-gated + private-post gating; one vote per user per poll).
create policy polls_select on public.polls for select to authenticated
  using (
    public.is_community_member(auth.uid())
    and exists (
      select 1 from public.community_posts cp
      where cp.id = public.polls.post_id
        and public.can_view_post(auth.uid(), cp.id)
    )
  );
create policy poll_options_select on public.poll_options for select to authenticated
  using (
    public.is_community_member(auth.uid())
    and exists (
      select 1 from public.polls p
      join public.community_posts cp on cp.id = p.post_id
      where p.id = public.poll_options.poll_id
        and public.can_view_post(auth.uid(), cp.id)
    )
  );
create policy poll_votes_select on public.poll_votes for select to authenticated
  using (
    public.is_community_member(auth.uid())
    and user_id = auth.uid()
    and exists (
      select 1 from public.polls p
      join public.community_posts cp on cp.id = p.post_id
      where p.id = public.poll_votes.poll_id
        and public.can_view_post(auth.uid(), cp.id)
    )
  );
create policy poll_votes_insert on public.poll_votes for insert to authenticated
  with check (user_id = auth.uid() and public.is_community_member(auth.uid()));
create policy poll_votes_update on public.poll_votes for update to authenticated
  using (user_id = auth.uid() and public.is_community_member(auth.uid()))
  with check (user_id = auth.uid() and public.is_community_member(auth.uid()));
create policy poll_votes_delete on public.poll_votes for delete to authenticated
  using (user_id = auth.uid() and public.is_community_member(auth.uid()));

-- RLS policies — stories (approved, non-expired, non-deleted; private stories only to
-- owner/accepted followers).
create policy stories_select on public.stories for select to authenticated
  using (
    public.is_community_member(auth.uid())
    and deleted_at is null
    and expires_at > now()
    and public.can_view_story(auth.uid(), id)
  );
create policy stories_insert on public.stories for insert to authenticated
  with check (author_id = auth.uid() and public.is_community_member(auth.uid()));
create policy stories_delete on public.stories for delete to authenticated
  using (author_id = auth.uid() and public.is_community_member(auth.uid()));

-- RLS policies — story views (ownership + approval).
create policy story_views_select on public.story_views for select to authenticated
  using (viewer_id = auth.uid() and public.is_community_member(auth.uid()));
create policy story_views_insert on public.story_views for insert to authenticated
  with check (viewer_id = auth.uid() and public.is_community_member(auth.uid()));

-- RLS policies — conversations / participants (participants only; approval-checked on write).
create policy conversations_select on public.conversations for select to authenticated
  using (
    public.is_community_member(auth.uid())
    and exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = public.conversations.id and cp.user_id = auth.uid()
    )
  );
create policy conversation_participants_select on public.conversation_participants for select to authenticated
  using (public.is_community_member(auth.uid()) and user_id = auth.uid());
create policy conversation_participants_insert on public.conversation_participants for insert to authenticated
  with check (user_id = auth.uid() and public.is_community_member(auth.uid()));
create policy conversation_participants_update on public.conversation_participants for update to authenticated
  using (user_id = auth.uid() and public.is_community_member(auth.uid()))
  with check (user_id = auth.uid() and public.is_community_member(auth.uid()));
create policy conversation_participants_delete on public.conversation_participants for delete to authenticated
  using (user_id = auth.uid() and public.is_community_member(auth.uid()));

-- RLS policies — messages (conversation participants only; hidden/globally-deleted rows
-- withheld; approval on writes).
create policy messages_select on public.messages for select to authenticated
  using (
    public.is_community_member(auth.uid())
    and exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = public.messages.conversation_id and cp.user_id = auth.uid()
    )
    and not exists (
      select 1 from public.message_hidden_for mhf
      where mhf.message_id = public.messages.id and mhf.user_id = auth.uid()
    )
  );
create policy message_hidden_for_select on public.message_hidden_for for select to authenticated
  using (user_id = auth.uid() and public.is_community_member(auth.uid()));
create policy message_hidden_for_insert on public.message_hidden_for for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.is_community_member(auth.uid())
    and exists (
      select 1 from public.messages m
      join public.conversation_participants cp on cp.conversation_id = m.conversation_id
      where m.id = message_id and cp.user_id = auth.uid()
    )
  );
create policy message_reactions_select on public.message_reactions for select to authenticated
  using (user_id = auth.uid() and public.is_community_member(auth.uid()));
create policy message_reactions_insert on public.message_reactions for insert to authenticated
  with check (user_id = auth.uid() and public.is_community_member(auth.uid()));
create policy message_reactions_update on public.message_reactions for update to authenticated
  using (user_id = auth.uid() and public.is_community_member(auth.uid()))
  with check (user_id = auth.uid() and public.is_community_member(auth.uid()));
create policy message_reactions_delete on public.message_reactions for delete to authenticated
  using (user_id = auth.uid() and public.is_community_member(auth.uid()));

-- RLS policies — notifications / blocks / mentions / hashtags.
create policy notifications_select on public.notifications for select to authenticated
  using (recipient_id = auth.uid() and public.is_community_member(auth.uid()));
create policy user_blocks_select on public.user_blocks for select to authenticated
  using (public.is_community_member(auth.uid()) and (blocker_id = auth.uid() or blocked_id = auth.uid()));
create policy user_blocks_insert on public.user_blocks for insert to authenticated
  with check (blocker_id = auth.uid() and public.is_community_member(auth.uid()));
create policy user_blocks_delete on public.user_blocks for delete to authenticated
  using (blocker_id = auth.uid() and public.is_community_member(auth.uid()));
create policy mentions_select on public.mentions for select to authenticated
  using (
    public.is_community_member(auth.uid())
    and (
      (post_id is null or public.can_view_post(auth.uid(), post_id))
      and (comment_id is null or exists (
        select 1 from public.post_comments pc
        join public.community_posts cp on cp.id = pc.post_id
        where pc.id = public.mentions.comment_id
          and pc.deleted_at is null
          and public.can_view_post(auth.uid(), cp.id)
      ))
    )
  );
create policy hashtags_select on public.hashtags for select to authenticated
  using (public.is_community_member(auth.uid()));
create policy post_hashtags_select on public.post_hashtags for select to authenticated
  using (
    public.is_community_member(auth.uid())
    and exists (
      select 1 from public.community_posts cp
      where cp.id = public.post_hashtags.post_id
        and cp.deleted_at is null
        and public.can_view_post(auth.uid(), cp.id)
    )
  );

-- SECURITY DEFINER RPCs (fixed search_path; identity from auth.uid(); restricted EXECUTE grants).
-- Trusted RPCs call private.is_approved() directly for cross-user approval checks so they are not
-- limited by the caller-lock on public.is_community_member / public.can_view_private_profile.

create or replace function public.create_conversation(p_other uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_me uuid := auth.uid();
  v_low uuid;
  v_high uuid;
  v_id uuid;
begin
  if v_me is null then raise exception 'not authenticated'; end if;
  if not private.is_approved(v_me) then raise exception 'not approved'; end if;
  if not private.is_approved(p_other) then raise exception 'target not approved'; end if;
  if v_me = p_other then raise exception 'cannot message self'; end if;
  if exists (
    select 1 from public.user_blocks
    where (blocker_id = v_me and blocked_id = p_other)
       or (blocker_id = p_other and blocked_id = v_me)
  ) then raise exception 'blocked'; end if;

  if v_me < p_other then v_low := v_me; v_high := p_other;
  else v_low := p_other; v_high := v_me; end if;

  insert into public.conversations(user_low, user_high) values (v_low, v_high)
  on conflict (user_low, user_high) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.conversations
    where user_low = v_low and user_high = v_high;
  end if;

  insert into public.conversation_participants(conversation_id, user_id) values (v_id, v_me)
  on conflict do nothing;
  insert into public.conversation_participants(conversation_id, user_id) values (v_id, p_other)
  on conflict do nothing;

  return v_id;
end;
$$;

create or replace function public.block_user(p_blocked_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'not authenticated'; end if;
  if not private.is_approved(v_me) then raise exception 'not approved'; end if;
  if v_me = p_blocked_id then raise exception 'cannot block self'; end if;
  if not private.is_approved(p_blocked_id) then raise exception 'target not approved'; end if;
  insert into public.user_blocks(blocker_id, blocked_id)
  values (v_me, p_blocked_id)
  on conflict do nothing;
end;
$$;

create or replace function public.unblock_user(p_blocked_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'not authenticated'; end if;
  if not private.is_approved(v_me) then raise exception 'not approved'; end if;
  delete from public.user_blocks
  where blocker_id = v_me and blocked_id = p_blocked_id;
end;
$$;

create or replace function public.send_message(p_conversation_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
  v_other uuid;
  v_is_participant boolean;
begin
  if v_me is null then raise exception 'not authenticated'; end if;
  if not private.is_approved(v_me) then raise exception 'not approved'; end if;
  if char_length(p_body) < 1 or char_length(p_body) > 5000 then raise exception 'invalid body length'; end if;

  -- Explicitly verify the caller is a participant of this conversation.
  select exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = p_conversation_id and cp.user_id = v_me
  ) into v_is_participant;
  if not v_is_participant then raise exception 'not a participant'; end if;

  -- Verify the conversation has exactly one other participant.
  select cp.user_id into v_other
  from public.conversation_participants cp
  where cp.conversation_id = p_conversation_id and cp.user_id <> v_me
  limit 1;

  if v_other is null then raise exception 'conversation has no other participant'; end if;
  if not private.is_approved(v_other) then raise exception 'target not approved'; end if;
  if exists (
    select 1 from public.user_blocks
    where (blocker_id = v_me and blocked_id = v_other)
       or (blocker_id = v_other and blocked_id = v_me)
  ) then raise exception 'blocked'; end if;

  insert into public.messages(conversation_id, sender_id, body)
  values (p_conversation_id, v_me, p_body) returning id into v_id;

  update public.conversations set last_message_at = now() where id = p_conversation_id;
  return v_id;
end;
$$;

create or replace function public.edit_message(p_message_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_me uuid := auth.uid();
  v_sender uuid;
  v_created timestamptz;
  v_globally_deleted timestamptz;
  v_conversation_id uuid;
begin
  if v_me is null then raise exception 'not authenticated'; end if;
  if not private.is_approved(v_me) then raise exception 'not approved'; end if;
  if char_length(p_body) < 1 or char_length(p_body) > 5000 then raise exception 'invalid body length'; end if;

  select sender_id, created_at, deleted_for_everyone_at, conversation_id
  into v_sender, v_created, v_globally_deleted, v_conversation_id
  from public.messages where id = p_message_id for update;

  if v_sender is null then raise exception 'message not found'; end if;
  if v_sender <> v_me then raise exception 'not owner'; end if;
  if v_globally_deleted is not null then raise exception 'message already deleted'; end if;
  if not exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = v_conversation_id and cp.user_id = v_me
  ) then raise exception 'not a participant'; end if;
  if now() - v_created > interval '15 minutes' then raise exception 'edit window expired'; end if;

  update public.messages set body = p_body, edited_at = now() where id = p_message_id;
end;
$$;

create or replace function public.delete_message(p_message_id uuid, p_for_everyone boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_me uuid := auth.uid();
  v_sender uuid;
  v_created timestamptz;
  v_conversation_id uuid;
begin
  if v_me is null then raise exception 'not authenticated'; end if;
  if not private.is_approved(v_me) then raise exception 'not approved'; end if;

  select sender_id, created_at, conversation_id
  into v_sender, v_created, v_conversation_id
  from public.messages where id = p_message_id for update;

  if v_sender is null then raise exception 'message not found'; end if;
  if not exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = v_conversation_id and cp.user_id = v_me
  ) then raise exception 'not a participant'; end if;

  if p_for_everyone then
    if v_sender <> v_me then raise exception 'not owner'; end if;
    if now() - v_created > interval '15 minutes' then raise exception 'delete window expired'; end if;
    update public.messages
    set body = '[deleted]', edited_at = now(), deleted_for_everyone_at = now()
    where id = p_message_id;
  else
    insert into public.message_hidden_for(message_id, user_id)
    values (p_message_id, v_me) on conflict do nothing;
  end if;
end;
$$;

create or replace function public.vote_poll(p_poll_id uuid, p_option_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_me uuid := auth.uid();
  v_expires timestamptz;
  v_option_poll uuid;
  v_post_private boolean;
  v_post_author uuid;
  v_deleted_at timestamptz;
begin
  if v_me is null then raise exception 'not authenticated'; end if;
  if not private.is_approved(v_me) then raise exception 'not approved'; end if;

  select p.expires_at into v_expires from public.polls p where p.id = p_poll_id;
  if v_expires is null then raise exception 'poll not found'; end if;
  if v_expires <= now() then raise exception 'poll expired'; end if;

  select cp.is_private, cp.author_id, cp.deleted_at into v_post_private, v_post_author, v_deleted_at
  from public.polls p
  join public.community_posts cp on cp.id = p.post_id
  where p.id = p_poll_id;
  if not found then raise exception 'poll not found'; end if;
  if v_deleted_at is not null then raise exception 'post deleted'; end if;
  if v_post_private and not public.can_view_private_profile(v_me, v_post_author) then
    raise exception 'not authorized to vote in this poll';
  end if;

  select poll_id into v_option_poll from public.poll_options where id = p_option_id;
  if v_option_poll is null or v_option_poll <> p_poll_id then raise exception 'option does not belong to poll'; end if;

  insert into public.poll_votes(poll_id, option_id, user_id)
  values (p_poll_id, p_option_id, v_me)
  on conflict (poll_id, user_id) do update set option_id = excluded.option_id, created_at = now();
end;
$$;

create or replace function public.create_notification(
  p_recipient_id uuid, p_actor_id uuid, p_type text, p_entity_type text, p_entity_id uuid, p_dedupe_key text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_id uuid;
  v_dedupe_key text;
  v_is_private boolean;
  v_author_id uuid;
  v_target_approved boolean;
  v_deleted_at timestamptz;
  v_expires_at timestamptz;
  v_parent_deleted_at timestamptz;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not private.is_approved(v_actor) then raise exception 'not approved'; end if;
  if p_actor_id is distinct from v_actor then raise exception 'actor mismatch'; end if;
  if p_recipient_id = v_actor then raise exception 'cannot notify self'; end if;
  if not private.is_approved(p_recipient_id) then raise exception 'recipient not approved'; end if;
  if p_type not in ('like','reaction','comment','reply','mention','post','story','message','poll','follow','system') then
    raise exception 'invalid notification type';
  end if;
  if p_entity_type not in ('post','comment','message','poll','story','conversation','profile') then
    raise exception 'invalid notification entity type';
  end if;

  -- Valid type/entity_type combinations: prevents fabricating notifications that pair an event with
  -- an entity it cannot meaningfully attach to.
  if (p_type, p_entity_type) not in (
    ('like','post'),('reaction','post'),
    ('comment','post'),('reply','comment'),
    ('mention','post'),('mention','comment'),
    ('story','story'),('message','message'),
    ('poll','poll'),('follow','profile'),('system','profile')
  ) then
    raise exception 'invalid notification type for entity';
  end if;

  -- Entity existence + recipient-visibility validation (private-content and conversation rules).
  -- This RPC is trusted (SECURITY DEFINER), so it validates the *recipient's* approval and accepted
  -- follow relationship directly instead of deferring to the caller-locked public.can_view_private_profile
  -- (which is locked to auth.uid() = the actor, not the recipient).
  if p_entity_type = 'post' then
    select cp.is_private, cp.author_id, cp.deleted_at
    into v_is_private, v_author_id, v_deleted_at
    from public.community_posts cp where cp.id = p_entity_id;
    if not found then raise exception 'post not found'; end if;
    if v_deleted_at is not null then raise exception 'post deleted'; end if;
    if v_is_private then
      if not private.is_approved(p_recipient_id) then raise exception 'recipient not approved'; end if;
      if p_recipient_id <> v_author_id and not exists (
        select 1 from public.follow_requests fr
        where fr.follower_id = p_recipient_id
          and fr.followee_id = v_author_id
          and fr.status = 'approved'::public.follow_request_status
      ) then
        raise exception 'recipient cannot view this post';
      end if;
    end if;
  elsif p_entity_type = 'comment' then
    select pc.id, pc.deleted_at, cp.is_private, cp.author_id, cp.deleted_at
    into v_id, v_deleted_at, v_is_private, v_author_id, v_parent_deleted_at
    from public.post_comments pc
    join public.community_posts cp on cp.id = pc.post_id
    where pc.id = p_entity_id;
    if not found then raise exception 'comment not found'; end if;
    if v_deleted_at is not null then raise exception 'comment deleted'; end if;
    if v_parent_deleted_at is not null then raise exception 'comment parent post deleted'; end if;
    if v_is_private then
      if not private.is_approved(p_recipient_id) then raise exception 'recipient not approved'; end if;
      if p_recipient_id <> v_author_id and not exists (
        select 1 from public.follow_requests fr
        where fr.follower_id = p_recipient_id
          and fr.followee_id = v_author_id
          and fr.status = 'approved'::public.follow_request_status
      ) then
        raise exception 'recipient cannot view this comment';
      end if;
    end if;
  elsif p_entity_type = 'poll' then
    select cp.is_private, cp.author_id, cp.deleted_at
    into v_is_private, v_author_id, v_deleted_at
    from public.polls p
    join public.community_posts cp on cp.id = p.post_id
    where p.id = p_entity_id;
    if not found then raise exception 'poll not found'; end if;
    if v_deleted_at is not null then raise exception 'poll parent post deleted'; end if;
    if v_is_private then
      if not private.is_approved(p_recipient_id) then raise exception 'recipient not approved'; end if;
      if p_recipient_id <> v_author_id and not exists (
        select 1 from public.follow_requests fr
        where fr.follower_id = p_recipient_id
          and fr.followee_id = v_author_id
          and fr.status = 'approved'::public.follow_request_status
      ) then
        raise exception 'recipient cannot view this poll';
      end if;
    end if;
  elsif p_entity_type = 'story' then
    select s.is_private, s.author_id, s.deleted_at, s.expires_at
    into v_is_private, v_author_id, v_deleted_at, v_expires_at
    from public.stories s where s.id = p_entity_id;
    if not found then raise exception 'story not found'; end if;
    if v_deleted_at is not null then raise exception 'story deleted'; end if;
    if v_expires_at <= now() then raise exception 'story expired'; end if;
    if v_is_private then
      if not private.is_approved(p_recipient_id) then raise exception 'recipient not approved'; end if;
      if p_recipient_id <> v_author_id and not exists (
        select 1 from public.follow_requests fr
        where fr.follower_id = p_recipient_id
          and fr.followee_id = v_author_id
          and fr.status = 'approved'::public.follow_request_status
      ) then
        raise exception 'recipient cannot view this story';
      end if;
    end if;
  elsif p_entity_type = 'message' then
    perform 1
    from public.messages m
    join public.conversation_participants cp on cp.conversation_id = m.conversation_id
    where m.id = p_entity_id and cp.user_id = p_recipient_id;
    if not found then raise exception 'message not found or recipient is not a participant'; end if;
  elsif p_entity_type = 'conversation' then
    perform 1
    from public.conversation_participants cp
    where cp.conversation_id = p_entity_id and cp.user_id = p_recipient_id;
    if not found then raise exception 'conversation not found or recipient is not a participant'; end if;
  elsif p_entity_type = 'profile' then
    perform 1 from public.profiles pr where pr.id = p_entity_id;
    if not found then raise exception 'profile not found'; end if;
    if p_recipient_id <> p_entity_id and not private.is_approved(p_entity_id) then
      raise exception 'profile not visible to recipient';
    end if;
  end if;

  -- Event-specific authorization: validate the complete actor-recipient-event relationship.
  -- comment -> post, reply -> comment. Never compare a post ID directly to a comment ID.
  if p_type = 'like' then
    perform 1 from public.post_likes pl
    join public.community_posts cp on cp.id = pl.post_id
    where pl.post_id = p_entity_id
      and pl.user_id = v_actor
      and cp.author_id = p_recipient_id;
    if not found then raise exception 'like notification requires actor liked the post and recipient is the post author'; end if;
  elsif p_type = 'reaction' then
    perform 1 from public.post_reactions pr
    join public.community_posts cp on cp.id = pr.post_id
    where pr.post_id = p_entity_id
      and pr.user_id = v_actor
      and cp.author_id = p_recipient_id;
    if not found then raise exception 'reaction notification requires actor reacted to the post and recipient is the post author'; end if;
  elsif p_type = 'comment' then
    -- comment -> post: entity_id is the post ID; actor authored a comment on it; recipient is post author.
    perform 1 from public.post_comments pc
    join public.community_posts cp on cp.id = pc.post_id
    where cp.id = p_entity_id
      and pc.author_id = v_actor
      and pc.deleted_at is null
      and cp.author_id = p_recipient_id;
    if not found then raise exception 'comment notification requires actor authored a comment on the post and recipient is the post author'; end if;
  elsif p_type = 'reply' then
    -- reply -> comment: entity_id is the reply comment ID; actor authored it; recipient is parent comment author.
    perform 1 from public.post_comments reply_c
    join public.post_comments parent_c on parent_c.id = reply_c.parent_id
    join public.community_posts cp on cp.id = parent_c.post_id
    where reply_c.id = p_entity_id
      and reply_c.author_id = v_actor
      and reply_c.deleted_at is null
      and reply_c.parent_id is not null
      and parent_c.deleted_at is null
      and cp.deleted_at is null
      and parent_c.author_id = p_recipient_id;
    if not found then raise exception 'reply notification requires actor authored the reply, parent comment exists, and recipient is the parent comment author'; end if;
  elsif p_type = 'mention' then
    if p_entity_type = 'post' then
      perform 1 from public.mentions m
      join public.community_posts cp on cp.id = m.post_id
      where m.post_id = p_entity_id
        and m.user_id = p_recipient_id
        and cp.author_id = v_actor
        and cp.deleted_at is null;
      if not found then raise exception 'mention notification requires an actual mention row targeting the recipient on a post authored by the actor'; end if;
    else
      perform 1 from public.mentions m
      join public.post_comments pc on pc.id = m.comment_id
      join public.community_posts cp on cp.id = pc.post_id
      where m.comment_id = p_entity_id
        and m.user_id = p_recipient_id
        and pc.author_id = v_actor
        and pc.deleted_at is null
        and cp.deleted_at is null;
      if not found then raise exception 'mention notification requires an actual mention row targeting the recipient on a comment authored by the actor'; end if;
    end if;
  elsif p_type = 'poll' then
    perform 1 from public.poll_votes pv
    join public.polls p on p.id = pv.poll_id
    join public.community_posts cp on cp.id = p.post_id
    where pv.poll_id = p_entity_id
      and pv.user_id = v_actor
      and cp.author_id = p_recipient_id;
    if not found then raise exception 'poll notification requires actor voted on the poll and recipient is the poll author'; end if;
  elsif p_type = 'message' then
    perform 1 from public.messages m
    join public.conversation_participants cp1 on cp1.conversation_id = m.conversation_id and cp1.user_id = v_actor
    join public.conversation_participants cp2 on cp2.conversation_id = m.conversation_id and cp2.user_id = p_recipient_id
    where m.id = p_entity_id
      and m.sender_id = v_actor;
    if not found then raise exception 'message notification requires actor is the message sender and recipient is the other conversation participant'; end if;
  elsif p_type = 'story' then
    perform 1 from public.stories s
    where s.id = p_entity_id
      and s.author_id = v_actor
      and s.deleted_at is null
      and s.expires_at > now();
    if not found then raise exception 'story notification requires actor authored a non-expired, non-deleted story'; end if;
    -- Require the recipient to have an approved follow relationship to the story author.
    perform 1 from public.follow_requests fr
    where fr.follower_id = p_recipient_id
      and fr.followee_id = v_actor
      and fr.status = 'approved'::public.follow_request_status;
    if not found then raise exception 'story notification requires recipient to follow the story author'; end if;
  elsif p_type = 'follow' then
    perform 1 from public.follow_requests fr
    where fr.follower_id = v_actor
      and fr.followee_id = p_recipient_id
      and fr.status = 'approved';
    if not found then raise exception 'follow notification requires an approved follow from the actor to the recipient'; end if;
  elsif p_type = 'system' then
    if not private.has_role(v_actor, 'admin'::public.app_role) then
      raise exception 'system notifications require admin';
    end if;
  end if;

  if exists (
    select 1 from public.user_blocks
    where (blocker_id = p_recipient_id and blocked_id = v_actor)
       or (blocker_id = v_actor and blocked_id = p_recipient_id)
  ) then raise exception 'blocked'; end if;

  -- Server-derived dedupe key: never trust a caller-provided key to suppress another user's notification.
  -- The key is deterministically derived from the event, actor, recipient, and entity.
  v_dedupe_key := p_type || ':' || p_entity_type || ':' || p_entity_id::text || ':' || v_actor::text || ':' || p_recipient_id::text;

  insert into public.notifications(recipient_id, actor_id, type, entity_type, entity_id, dedupe_key)
  values (p_recipient_id, v_actor, p_type, p_entity_type, p_entity_id, v_dedupe_key)
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  return v_id;
end;
$$;

-- Trigger: poll option count 2-6 (concurrency-safe).
-- Row-level trigger (NEW/OLD are valid here). Locks the poll row FOR UPDATE so concurrent option
-- mutations for the same poll serialise and never observe an inconsistent count.
--   INSERT : reject if it would exceed 6 options (upper bound).
--   UPDATE : reject if it moves the option to another poll, or if it leaves <2 options (lower bound).
--   DELETE : reject if it would leave <2 options (lower bound).
-- Poll creation (poll row + first options) is deferred to a later phase; the future create_poll RPC
-- must create the poll and all of its options atomically and validate the final count is 2-6. This
-- trigger guards every supported write path once options exist.
create or replace function public.enforce_poll_option_bounds()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_poll_id uuid;
  v_count int;
begin
  if TG_OP = 'UPDATE' and NEW.poll_id is distinct from OLD.poll_id then
    raise exception 'cannot move a poll option to a different poll';
  end if;
  v_poll_id := coalesce(NEW.poll_id, OLD.poll_id);
  perform 1 from public.polls where id = v_poll_id for update;
  select count(*) into v_count from public.poll_options where poll_id = v_poll_id;
  if TG_OP = 'INSERT' and v_count > 6 then
    raise exception 'poll cannot have more than 6 options';
  end if;
  if TG_OP in ('UPDATE','DELETE') and v_count < 2 then
    raise exception 'poll must have at least 2 options';
  end if;
  return null;
end;
$$;

drop trigger if exists trg_poll_option_count on public.poll_options;
create trigger trg_poll_option_bounds
after insert or update or delete on public.poll_options
for each row
execute function public.enforce_poll_option_bounds();

revoke all on function public.enforce_poll_option_bounds() from public;

-- Trigger: comment nesting depth one + same post (row-level trigger; NEW is valid here).
create or replace function public.enforce_comment_rules()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_parent_post uuid;
  v_parent_depth int;
begin
  if TG_OP = 'INSERT' or TG_OP = 'UPDATE' then
    if NEW.parent_id is not null then
      select post_id into v_parent_post from public.post_comments where id = NEW.parent_id;
      if v_parent_post is null then raise exception 'parent comment not found'; end if;
      if v_parent_post <> NEW.post_id then raise exception 'parent comment belongs to another post'; end if;
      select count(*) into v_parent_depth from public.post_comments where id = NEW.parent_id and parent_id is not null;
      if v_parent_depth > 0 then raise exception 'nesting depth exceeds one reply level'; end if;
      if NEW.parent_id = NEW.id then raise exception 'comment cannot reply to itself'; end if;
    end if;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_comment_rules on public.post_comments;
create trigger trg_comment_rules
after insert or update on public.post_comments
for each row
execute function public.enforce_comment_rules();

revoke all on function public.enforce_comment_rules() from public;

-- Restricted RPC execution grants (no PUBLIC/anon access).
revoke all on function public.create_conversation(uuid) from public;
revoke all on function public.block_user(uuid) from public;
revoke all on function public.unblock_user(uuid) from public;
revoke all on function public.send_message(uuid, text) from public;
revoke all on function public.edit_message(uuid, text) from public;
revoke all on function public.delete_message(uuid, boolean) from public;
revoke all on function public.vote_poll(uuid, uuid) from public;
revoke all on function public.create_notification(uuid, uuid, text, text, uuid, text) from public;
grant execute on function public.create_conversation(uuid) to authenticated;
grant execute on function public.block_user(uuid) to authenticated;
grant execute on function public.unblock_user(uuid) to authenticated;
grant execute on function public.send_message(uuid, text) to authenticated;
grant execute on function public.edit_message(uuid, text) to authenticated;
grant execute on function public.delete_message(uuid, boolean) to authenticated;
grant execute on function public.vote_poll(uuid, uuid) to authenticated;
grant execute on function public.create_notification(uuid, uuid, text, text, uuid, text) to authenticated;
