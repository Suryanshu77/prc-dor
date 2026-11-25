BEGIN;

-- Unread message count support and removal of message notifications from the global bell.

-- 1. send_message preserves all validation/security/return behavior but no longer
--    creates global notification rows for new messages.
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

  return v_id;
end;
$$;

-- 2. Mark the current user's participant row as read.
create or replace function public.mark_conversation_read(p_conversation_id uuid)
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
  if not exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = p_conversation_id and cp.user_id = v_me
  ) then
    raise exception 'not a participant';
  end if;

  update public.conversation_participants
     set last_read_at = now()
   where conversation_id = p_conversation_id
     and user_id = v_me;
end;
$$;

-- 3. Count individual unread messages for the authenticated user.
create or replace function public.get_unread_message_count()
returns bigint
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select count(*)::bigint
  from public.messages m
  join public.conversation_participants cp
    on cp.conversation_id = m.conversation_id
  where cp.user_id = auth.uid()
    and cp.archived_at is null
    and m.sender_id is not null
    and m.sender_id <> cp.user_id
    and m.deleted_for_everyone_at is null
    and (cp.last_read_at is null or m.created_at > cp.last_read_at)
    and not exists (
      select 1 from public.message_hidden_for mhf
      where mhf.message_id = m.id
        and mhf.user_id = cp.user_id
    );
$$;

revoke all on function public.send_message(uuid, text) from public;
revoke all on function public.send_message(uuid, text) from anon;
revoke all on function public.mark_conversation_read(uuid) from public;
revoke all on function public.mark_conversation_read(uuid) from anon;
revoke all on function public.get_unread_message_count() from public;
revoke all on function public.get_unread_message_count() from anon;
grant execute on function public.send_message(uuid, text) to authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
grant execute on function public.get_unread_message_count() to authenticated;

COMMIT;
