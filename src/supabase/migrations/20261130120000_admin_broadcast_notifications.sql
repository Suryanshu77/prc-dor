BEGIN;

alter table public.notifications
  add column if not exists message text,
  add column if not exists image_data text;

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check check (
    type in (
      'like','reaction','comment','reply','mention','post','story','message',
      'poll','follow','follow_request','system','broadcast'
    )
  );

alter table public.notifications drop constraint if exists notifications_broadcast_message_check;
alter table public.notifications
  add constraint notifications_broadcast_message_check check (
    type <> 'broadcast'
    or (message is not null and char_length(btrim(message)) between 1 and 2000)
  );

alter table public.notifications drop constraint if exists notifications_broadcast_image_check;
alter table public.notifications
  add constraint notifications_broadcast_image_check check (
    image_data is null
    or (
      type = 'broadcast'
      and image_data ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'
      and char_length(image_data) <= 3145728
    )
  );

create or replace function public.admin_send_broadcast(
  p_broadcast_id uuid,
  p_message text,
  p_image_data text default null
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin uuid := auth.uid();
  v_message text := nullif(btrim(p_message), '');
  v_count integer := 0;
begin
  if v_admin is null then
    raise exception 'not authenticated';
  end if;

  if not private.has_role(v_admin, 'admin'::public.app_role) then
    raise exception 'admin only';
  end if;

  if p_broadcast_id is null then
    raise exception 'broadcast id required';
  end if;

  if v_message is null then
    raise exception 'message required';
  end if;

  if char_length(v_message) > 2000 then
    raise exception 'message too long';
  end if;

  if p_image_data is not null then
    if char_length(p_image_data) > 3145728 then
      raise exception 'image too large';
    end if;
    if p_image_data !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$' then
      raise exception 'invalid image';
    end if;
  end if;

  insert into public.notifications(
    recipient_id,
    actor_id,
    type,
    entity_type,
    entity_id,
    message,
    image_data,
    dedupe_key
  )
  select
    pr.id,
    v_admin,
    'broadcast',
    'profile',
    v_admin,
    v_message,
    p_image_data,
    'broadcast:' || p_broadcast_id::text || ':' || pr.id::text
  from public.profiles pr
  where pr.id <> v_admin
    and private.is_approved(pr.id)
  on conflict (dedupe_key) do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.admin_send_broadcast(uuid, text, text) from public;
revoke all on function public.admin_send_broadcast(uuid, text, text) from anon;
grant execute on function public.admin_send_broadcast(uuid, text, text) to authenticated;

COMMIT;
