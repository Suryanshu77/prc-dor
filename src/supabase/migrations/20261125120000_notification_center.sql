BEGIN;

-- Centralized notification center: incremental backend support.
-- Adds realtime delivery for public.notifications, a follow_request notification type,
-- read-state RPCs, and automatic notification creation for messages and follow requests.

-- 1. Realtime delivery for ordinary user notifications.
alter table public.notifications replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'notifications'
    ) then
      alter publication supabase_realtime add table public.notifications;
    end if;
  end if;
end $$;

-- 2. Allow the follow_request notification type.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check check (
    type in ('like','reaction','comment','reply','mention','post','story','message','poll','follow','follow_request','system')
  );

-- 3. Trusted read-state RPCs (clients hold SELECT only on notifications).
create or replace function public.mark_notification_read(p_notification_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  update public.notifications
     set read_at = coalesce(read_at, now())
   where id = p_notification_id
     and recipient_id = v_uid;
end;
$$;

create or replace function public.mark_all_notifications_read()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  update public.notifications
     set read_at = coalesce(read_at, now())
   where recipient_id = v_uid
     and read_at is null;
end;
$$;

revoke all on function public.mark_notification_read(uuid) from public;
revoke all on function public.mark_all_notifications_read() from public;
grant execute on function public.mark_notification_read(uuid) to authenticated;
grant execute on function public.mark_all_notifications_read() to authenticated;

-- 4. Extend create_notification with follow_request (pending request) support.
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
  if p_type not in ('like','reaction','comment','reply','mention','post','story','message','poll','follow','follow_request','system') then
    raise exception 'invalid notification type';
  end if;
  if p_entity_type not in ('post','comment','message','poll','story','conversation','profile') then
    raise exception 'invalid notification entity type';
  end if;

  if (p_type, p_entity_type) not in (
    ('like','post'),('reaction','post'),
    ('comment','post'),('reply','comment'),
    ('mention','post'),('mention','comment'),
    ('story','story'),('message','message'),
    ('poll','poll'),('follow','profile'),('follow_request','profile'),('system','profile')
  ) then
    raise exception 'invalid notification type for entity';
  end if;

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
    perform 1 from public.post_comments pc
    join public.community_posts cp on cp.id = pc.post_id
    where cp.id = p_entity_id
      and pc.author_id = v_actor
      and pc.deleted_at is null
      and cp.author_id = p_recipient_id;
    if not found then raise exception 'comment notification requires actor authored a comment on the post and recipient is the post author'; end if;
  elsif p_type = 'reply' then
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
  elsif p_type = 'follow_request' then
    perform 1 from public.follow_requests fr
    where fr.follower_id = v_actor
      and fr.followee_id = p_recipient_id
      and fr.status = 'pending';
    if not found then raise exception 'follow request notification requires a pending follow request from the actor to the recipient'; end if;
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

  v_dedupe_key := p_type || ':' || p_entity_type || ':' || p_entity_id::text || ':' || v_actor::text || ':' || p_recipient_id::text;

  insert into public.notifications(recipient_id, actor_id, type, entity_type, entity_id, dedupe_key)
  values (p_recipient_id, v_actor, p_type, p_entity_type, p_entity_id, v_dedupe_key)
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  return v_id;
end;
$$;

-- 5. send_message now notifies the other participant.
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

  select exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = p_conversation_id and cp.user_id = v_me
  ) into v_is_participant;
  if not v_is_participant then raise exception 'not a participant'; end if;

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

  begin
    perform public.create_notification(v_other, v_me, 'message', 'message', v_id, null);
  exception when others then
    null;
  end;

  return v_id;
end;
$$;

-- 6. request_follow now notifies the followee.
create or replace function public.request_follow(_followee uuid)
returns public.follow_request_status
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_follower uuid := auth.uid();
  v_status public.follow_request_status;
begin
  if v_follower is null then
    raise exception 'follow request: not authenticated';
  end if;
  perform private.assert_voter_approved(v_follower);

  if _followee is null or _followee = v_follower then
    raise exception 'follow request: cannot follow yourself';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = _followee and private.is_approved(p.id)
  ) then
    raise exception 'follow request: player not found';
  end if;

  insert into public.follow_requests (follower_id, followee_id, status)
  values (v_follower, _followee, 'pending'::public.follow_request_status)
  on conflict (follower_id, followee_id) do nothing;

  select fr.status into v_status
  from public.follow_requests fr
  where fr.follower_id = v_follower and fr.followee_id = _followee;

  if v_status = 'rejected'::public.follow_request_status then
    update public.follow_requests
       set status = 'pending'::public.follow_request_status,
           decided_at = null,
           decided_by = null,
           updated_at = now()
     where follower_id = v_follower and followee_id = _followee
     returning status into v_status;
  end if;

  if coalesce(v_status, 'pending'::public.follow_request_status) = 'pending'::public.follow_request_status then
    begin
      perform public.create_notification(_followee, v_follower, 'follow_request', 'profile', v_follower, null);
      -- Reopening a declined request must make the existing notification unread again
      -- without creating a duplicate (dedupe_key is unique).
      update public.notifications
         set read_at = null,
             created_at = now()
       where recipient_id = _followee
         and actor_id = v_follower
         and type = 'follow_request'
         and entity_type = 'profile'
         and entity_id = v_follower
         and dedupe_key = 'follow_request:profile:' || v_follower::text || ':' || v_follower::text || ':' || _followee::text;
    exception when others then
      null;
    end;
  end if;

  return coalesce(v_status, 'pending'::public.follow_request_status);
end;
$$;

revoke all on function public.send_message(uuid, text) from public;
revoke all on function public.send_message(uuid, text) from anon;
revoke all on function public.request_follow(uuid) from public;
revoke all on function public.request_follow(uuid) from anon;
grant execute on function public.send_message(uuid, text) to authenticated;
grant execute on function public.request_follow(uuid) to authenticated;

-- 7. Revoke/create_notification remains granted (already granted by community migration).
revoke all on function public.create_notification(uuid, uuid, text, text, uuid, text) from public;
revoke all on function public.create_notification(uuid, uuid, text, text, uuid, text) from anon;
grant execute on function public.create_notification(uuid, uuid, text, text, uuid, text) to authenticated;

COMMIT;
