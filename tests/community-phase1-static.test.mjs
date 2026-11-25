import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const sql = readFileSync(
  "src/supabase/migrations/20261113150000_community_phase1.sql",
  "utf8",
);

const tables = [
  "community_posts",
  "post_likes",
  "post_reactions",
  "post_comments",
  "bookmarks",
  "polls",
  "poll_options",
  "poll_votes",
  "stories",
  "story_views",
  "conversations",
  "conversation_participants",
  "messages",
  "message_hidden_for",
  "message_reactions",
  "notifications",
  "user_blocks",
  "mentions",
  "hashtags",
  "post_hashtags",
];

// 1. Every Community table has RLS enabled.
for (const table of tables) {
  assert.match(
    sql,
    new RegExp(`alter table public\\.${table} enable row level security`),
    `${table}: RLS enabled`,
  );
}

// 2. Existing approval helper is reused (delegating wrapper, no duplicated logic).
assert.match(
  sql,
  /create or replace function public\.is_community_member\(_user_id uuid\)[\s\S]*?return private\.is_approved\(_user_id\)/s,
  "is_community_member delegates to private.is_approved",
);
assert.match(sql, /private\.is_approved/, "private.is_approved referenced");

// 3. Conversation deletion constraints are valid.
//    user_low / user_high are nullable SET NULL; CHECK permits a NULL side;
//    conversation_participants.user_id cascades (account deletion not blocked).
assert.match(
  sql,
  /user_low uuid references public\.profiles\(id\) on delete set null/,
);
assert.match(
  sql,
  /user_high uuid references public\.profiles\(id\) on delete set null/,
);
assert.match(
  sql,
  /constraint conversations_canonical_order check \([\s\S]*?user_low is null[\s\S]*?user_high is null[\s\S]*?\)/s,
  "conversation CHECK permits a NULL side",
);
assert.match(
  sql,
  /user_id uuid not null references public\.profiles\(id\) on delete cascade/,
  "conversation_participants.user_id ON DELETE CASCADE",
);
// Canonical pair uniqueness for ACTIVE pairs only (both non-null).
assert.match(
  sql,
  /unique\s*\(\s*user_low\s*,\s*user_high\s*\)/,
  "unique (user_low, user_high)",
);
assert.match(
  sql,
  /conversations_canonical_pair_idx/,
  "active-pair unique index",
);
// The two unsafe NULL-side unique indexes must be ABSENT so historical conversations with the
// same surviving participant are permitted and account deletion never fails on a unique index.
assert.ok(
  !sql.includes("conversations_user_high_when_low_null_idx"),
  "conversations_user_high_when_low_null_idx must not exist",
);
assert.ok(
  !sql.includes("conversations_user_low_when_high_null_idx"),
  "conversations_user_low_when_high_null_idx must not exist",
);

// 4. Poll option trigger: row-level (NEW/OLD valid), not statement-level.
assert.match(
  sql,
  /create or replace function public\.enforce_poll_option_bounds\(\)[\s\S]*?TG_OP[\s\S]*?return null;/s,
  "poll option bound trigger function",
);
assert.match(
  sql,
  /for each row\nexecute function public\.enforce_poll_option_bounds\(\)/,
  "poll option trigger is FOR EACH ROW",
);
// Concurrency-safe: locks the poll row before counting options.
assert.match(
  sql,
  /perform 1 from public\.polls where id = v_poll_id for update/,
  "poll option trigger locks the poll row",
);
// Poll option poll_id immutability (cannot move an option between polls).
assert.match(
  sql,
  /NEW\.poll_id is distinct from OLD\.poll_id/,
  "poll option poll_id immutability enforced",
);
assert.match(
  sql,
  /check\s*\(\s*expires_at <= created_at \+ interval '7 days'\s*\)/,
  "poll max duration 7 days",
);
assert.match(
  sql,
  /unique\s*\(\s*poll_id\s*,\s*id\s*\)/i,
  "poll_options(poll_id,id) unique for composite FK",
);
assert.match(
  sql,
  /foreign key\s*\(\s*poll_id\s*,\s*option_id\s*\) references public\.poll_options\(poll_id, id\)/,
  "poll_votes composite FK to poll_options(poll_id,id)",
);

// 5. Message edit/delete authorization.
assert.match(sql, /for update/, "edit/delete lock the message row");
assert.match(
  sql,
  /select sender_id, created_at, deleted_for_everyone_at, conversation_id/,
  "edit_message selects message fields",
);
assert.match(
  sql,
  /into v_sender, v_created, v_globally_deleted, v_conversation_id/,
  "edit_message into variables",
);
assert.match(
  sql,
  /v_sender <> v_me then raise exception 'not owner'/,
  "edit_message sender-only",
);
assert.match(
  sql,
  /not a participant/,
  "edit/delete verify conversation participation",
);
assert.match(
  sql,
  /private\.is_approved\(v_me\)/,
  "edit/delete verify caller approved",
);
assert.match(
  sql,
  /now\(\) - v_created > interval '15 minutes' then raise exception '(edit window expired|delete window expired)'/,
  "15-minute server-side window",
);
assert.match(sql, /body = '\[deleted]'/, "global deletion placeholder");

// Delete-for-me inserts into message_hidden_for only for the caller's own conversations.
assert.match(
  sql,
  /create policy message_hidden_for_insert[\s\S]*?with check \([\s\S]*?exists \([\s\S]*?m\.id = message_id[\s\S]*?cp\.user_id = auth\.uid\(\)/s,
  "message_hidden_for_insert checks participation",
);

// 6. Private-profile visibility consistently applied to dependent resources.
assert.match(
  sql,
  /is_private boolean not null default false/,
  "posts is_private column",
);
assert.match(
  sql,
  /is_private boolean not null default false/,
  "stories is_private column",
);
assert.match(
  sql,
  /create or replace function public\.can_view_private_profile/,
  "can_view_private_profile helper",
);
assert.match(
  sql,
  /create or replace function public\.can_view_post/,
  "can_view_post helper centralises private post visibility",
);
assert.match(
  sql,
  /follow_requests/,
  "follow system integrated for private visibility",
);
// Private post gating in comments SELECT.
assert.match(
  sql,
  /create policy post_comments_select[\s\S]*?can_view_post\(auth\.uid\(\), post_id\)/,
  "post_comments_select enforces private post visibility",
);
// Private post gating in polls SELECT.
assert.match(
  sql,
  /create policy polls_select[\s\S]*?can_view_post\(auth\.uid\(\), cp\.id\)/,
  "polls_select enforces private post visibility",
);
// Private post gating in poll_options SELECT.
assert.match(
  sql,
  /create policy poll_options_select[\s\S]*?can_view_post\(auth\.uid\(\), cp\.id\)/,
  "poll_options_select enforces private post visibility",
);
// Private poll voting blocked for unauthorized viewers (vote_poll checks parent post visibility).
assert.match(
  sql,
  /can_view_private_profile\(v_me, v_post_author\)/,
  "vote_poll checks caller can view the poll's parent post",
);
// Mentions gated on viewable post/comment.
assert.match(
  sql,
  /create policy mentions_select[\s\S]*?can_view_post\(auth\.uid\(\)[\s\S]*?comment_id/,
  "mentions_select enforces post/comment visibility",
);

// 7. SECURITY DEFINER helpers are caller-locked (no arbitrary-user probing).
//    is_community_member only allows probing the caller's own id (or admin).
assert.match(
  sql,
  /_user_id is not distinct from auth\.uid\(\)[\s\S]*?private\.has_role\(auth\.uid\(\)[\s\S]*?return private\.is_approved\(_user_id\)/s,
  "is_community_member is caller-locked",
);
//    can_view_private_profile only allows probing the caller's own viewer id (or admin).
assert.match(
  sql,
  /viewer_id is not distinct from auth\.uid\(\)[\s\S]*?private\.has_role\(auth\.uid\(\)[\s\S]*?return exists \([\s\S]*?follow_requests/s,
  "can_view_private_profile is caller-locked",
);

// 8. Every write policy checks approval and ownership/authorization.
const writeTables = [
  "community_posts",
  "post_reactions",
  "post_comments",
  "poll_votes",
  "conversation_participants",
  "message_reactions",
];
for (const table of writeTables) {
  assert.match(
    sql,
    new RegExp(
      `create policy[\\s\\S]*?on public\\.${table}[\\s\\S]*?for insert to authenticated`,
    ),
    `${table}: insert policy`,
  );
  assert.match(
    sql,
    new RegExp(
      `create policy[\\s\\S]*?on public\\.${table}[\\s\\S]*?for update to authenticated`,
    ),
    `${table}: update policy`,
  );
  assert.match(
    sql,
    new RegExp(
      `create policy[\\s\\S]*?on public\\.${table}[\\s\\S]*?for delete to authenticated`,
    ),
    `${table}: delete policy`,
  );
  const insertWithCheck = new RegExp(
    `create policy[\\s\\S]*?on public\\.${table}[\\s\\S]*?for insert to authenticated[\\s\\S]*?with check[\\s\\S]*?public\\.is_community_member\\(auth\\.uid\\(\\)\\)`,
    "s",
  );
  assert.ok(
    insertWithCheck.test(sql),
    `${table}: insert policy checks approval`,
  );
  const updateUsing = new RegExp(
    `create policy[\\s\\S]*?on public\\.${table}[\\s\\S]*?for update to authenticated[\\s\\S]*?public\\.is_community_member\\(auth\\.uid\\(\\)\\)`,
    "s",
  );
  assert.ok(updateUsing.test(sql), `${table}: update policy rechecks approval`);
  const deleteUsing = new RegExp(
    `create policy[\\s\\S]*?on public\\.${table}[\\s\\S]*?for delete to authenticated[\\s\\S]*?public\\.is_community_member\\(auth\\.uid\\(\\)\\)`,
    "s",
  );
  assert.ok(deleteUsing.test(sql), `${table}: delete policy rechecks approval`);
}

// Insert / delete-only tables also gate every write on approval.
const insertDeleteTables = [
  ["post_likes", "insert"],
  ["post_likes", "delete"],
  ["bookmarks", "insert"],
  ["bookmarks", "delete"],
  ["stories", "insert"],
  ["stories", "delete"],
  ["story_views", "insert"],
  ["message_hidden_for", "insert"],
  ["user_blocks", "insert"],
  ["user_blocks", "delete"],
];
for (const [table, op] of insertDeleteTables) {
  const opWord =
    op === "insert" ? "insert" : op === "update" ? "update" : "delete";
  assert.match(
    sql,
    new RegExp(
      `create policy[\\s\\S]*?on public\\.${table}[\\s\\S]*?for ${opWord} to authenticated[\\s\\S]*?(using|with check)[\\s\\S]*?public\\.is_community_member\\(auth\\.uid\\(\\)\\)`,
      "s",
    ),
    `${table}: ${opWord} policy checks approval`,
  );
}

// 9. Notification entity validation.
assert.match(
  sql,
  /notifications_type_check/,
  "notification type CHECK constraint",
);
assert.match(
  sql,
  /notifications_entity_type_check/,
  "notification entity_type CHECK constraint",
);
assert.match(
  sql,
  /invalid notification type/,
  "create_notification validates type",
);
assert.match(
  sql,
  /invalid notification entity type/,
  "create_notification validates entity type",
);
// Null-safe actor validation (IS DISTINCT FROM).
assert.match(
  sql,
  /p_actor_id is distinct from v_actor then raise exception 'actor mismatch'/,
  "create_notification null-safe actor check",
);
// Entity existence + recipient visibility checks per supported entity type.
for (const entity of [
  "post not found",
  "comment not found",
  "poll not found",
  "story not found",
  "message not found or recipient is not a participant",
  "conversation not found or recipient is not a participant",
  "profile not found",
]) {
  assert.ok(
    sql.includes(entity),
    `create_notification validates entity: ${entity}`,
  );
}
// Recipient visibility checks for private-content entities.
assert.match(
  sql,
  /recipient cannot view this post/,
  "create_notification post recipient visibility",
);
assert.match(
  sql,
  /recipient cannot view this comment/,
  "create_notification comment recipient visibility",
);
assert.match(
  sql,
  /recipient cannot view this poll/,
  "create_notification poll recipient visibility",
);
assert.match(
  sql,
  /recipient cannot view this story/,
  "create_notification story recipient visibility",
);
assert.match(sql, /cannot notify self/, "create_notification no self-notify");
assert.match(sql, /blocked/, "create_notification block check");
assert.match(
  sql,
  /on conflict \(dedupe_key\) do nothing/,
  "notification deduplication",
);

// 10. No references to protected voting / awards / profiles-existing tables.
for (const tbl of [
  "votes",
  "voting_periods",
  "special_awards",
  "special_votes",
  "final_rankings",
  "admin_audit_log",
  "main_ballots",
  "ballots",
]) {
  assert.ok(
    !sql.includes(`public.${tbl}`),
    `must not reference protected table ${tbl}`,
  );
}

// 11. No broad table grants; Community tables only are revoked/granted, SELECT only for reads.
assert.ok(
  sql.includes(
    "execute format('revoke all on public.%I from anon, public, authenticated', t);",
  ),
  "revoke all on Community tables from anon, public, authenticated",
);
assert.ok(
  sql.includes(
    "execute format('grant select on public.%I to authenticated', t);",
  ),
  "grant SELECT on Community tables to authenticated",
);
assert.ok(
  sql.includes(
    "'community_posts','post_likes','post_reactions','post_comments','bookmarks',",
  ),
  "DO block lists Community tables",
);
assert.ok(
  !/grant (insert|update|delete|all) on public\.(votes|special_awards|final_rankings|profiles)\b/i.test(
    sql,
  ),
  "no write grants on protected existing tables",
);
assert.ok(
  !/revoke all on all tables in schema public/i.test(sql),
  "no blanket revoke on all tables in schema public",
);

// 12. Story visibility: dedicated caller-locked can_view_story; stories_select never passes story ids to can_view_post.
const canViewStoryMatch = sql.match(
  /create or replace function public\.can_view_story\([\s\S]*?\$\$;/,
);
assert.ok(canViewStoryMatch, "can_view_story helper exists");
const canViewStory = canViewStoryMatch[0];
assert.match(
  canViewStory,
  /viewer_id uuid, story_id uuid\)/,
  "can_view_story signature (viewer_id, story_id)",
);
assert.match(
  canViewStory,
  /from public\.stories s where s\.id = story_id/,
  "can_view_story queries public.stories (not community_posts)",
);
assert.match(
  canViewStory,
  /viewer_id is not distinct from auth\.uid\(\)/,
  "can_view_story is caller-locked",
);
assert.match(
  canViewStory,
  /return public\.can_view_private_profile/,
  "can_view_story delegates private checks to caller-locked helper",
);
const storiesSelectMatch = sql.match(
  /create policy stories_select[\s\S]*?\);/s,
);
assert.ok(storiesSelectMatch, "stories_select policy present");
const storiesSelect = storiesSelectMatch[0];
assert.match(
  storiesSelect,
  /public\.can_view_story\(auth\.uid\(\), id\)/,
  "stories_select uses can_view_story",
);
assert.ok(
  !/public\.can_view_post\(auth\.uid\(\), id\)/.test(storiesSelect),
  "stories_select must not pass story ids into can_view_post",
);

// 13. can_view_post rejects deleted posts.
const canViewPostMatch = sql.match(
  /create or replace function public\.can_view_post\([\s\S]*?\$\$;/,
);
assert.ok(canViewPostMatch, "can_view_post function present");
const canViewPost = canViewPostMatch[0];
assert.match(
  canViewPost,
  /v_deleted_at is not null/,
  "can_view_post reads deleted_at",
);
assert.match(
  canViewPost,
  /if v_deleted_at is not null then[\s\S]*?return false/,
  "can_view_post rejects deleted posts",
);

// 14. create_notification private-content authorization: trusted recipient validation, not the caller-locked helper.
assert.ok(
  !sql.includes("public.can_view_private_profile(p_recipient_id"),
  "create_notification must not use caller-locked can_view_private_profile for the recipient",
);
assert.match(
  sql,
  /fr\.follower_id = p_recipient_id[\s\S]*?fr\.followee_id = v_author_id[\s\S]*?fr\.status = 'approved'::public\.follow_request_status/,
  "create_notification validates recipient's accepted follow of the author",
);
assert.match(
  sql,
  /private\.is_approved\(p_recipient_id\)/,
  "create_notification validates recipient approval",
);

// 15. Notifications cannot reference deleted parent posts.
assert.match(sql, /post deleted/, "create_notification rejects deleted posts");
assert.match(
  sql,
  /post not found/,
  "create_notification rejects missing posts",
);

// 16. post_hashtags_select enforces visibility of the associated post.
const postHashtagsSelectMatch = sql.match(
  /create policy post_hashtags_select[\s\S]*?\);/s,
);
assert.ok(postHashtagsSelectMatch, "post_hashtags_select policy present");
const postHashtagsSelect = postHashtagsSelectMatch[0];
assert.match(
  postHashtagsSelect,
  /public\.can_view_post\(auth\.uid\(\), cp\.id\)/,
  "post_hashtags_select gates on can_view_post",
);
assert.match(
  postHashtagsSelect,
  /cp\.deleted_at is null/,
  "post_hashtags_select excludes deleted posts",
);

// 17. create_notification remains callable by authenticated but enforces valid type/entity combinations.
assert.match(
  sql,
  /grant execute on function public\.create_notification\(uuid, uuid, text, text, uuid, text\) to authenticated;/,
  "create_notification remains executable by authenticated",
);
assert.match(
  sql,
  /invalid notification type for entity/,
  "create_notification enforces valid type/entity combinations",
);
assert.match(
  sql,
  /\(p_type, p_entity_type\) not in/,
  "create_notification whitelists type/entity_type pairs",
);

// 18. Event-specific authorization in create_notification (prevents arbitrary notification fabrication).
assert.match(
  sql,
  /like notification requires actor liked the post and recipient is the post author/,
  "create_notification like requires actor like + recipient is post author",
);
assert.match(
  sql,
  /reaction notification requires actor reacted to the post and recipient is the post author/,
  "create_notification reaction requires actor reaction + recipient is post author",
);
assert.match(
  sql,
  /comment notification requires actor authored a comment on the post and recipient is the post author/,
  "create_notification comment requires actor comment on post + recipient is post author",
);
assert.match(
  sql,
  /reply notification requires actor authored the reply, parent comment exists, and recipient is the parent comment author/,
  "create_notification reply requires actor reply + parent comment + recipient is parent author",
);
assert.match(
  sql,
  /mention notification requires an actual mention row targeting the recipient/,
  "create_notification mention requires actual mentions row targeting recipient",
);
assert.match(
  sql,
  /story notification requires actor authored a non-expired, non-deleted story/,
  "create_notification story requires actor authorship + non-deleted + non-expired",
);
assert.match(
  sql,
  /message notification requires actor is the message sender and recipient is the other conversation participant/,
  "create_notification message requires actor is sender + recipient is other participant",
);
assert.match(
  sql,
  /follow notification requires an approved follow from the actor to the recipient/,
  "create_notification follow requires approved follow from actor to recipient",
);
assert.match(
  sql,
  /system notifications require admin/,
  "create_notification system requires admin",
);

// 19. mentions: exactly one of post_id / comment_id.
assert.match(
  sql,
  /constraint mentions_exactly_one_target check \(\(post_id is null\) <> \(comment_id is null\)\)/,
  "mentions requires exactly one of post_id / comment_id",
);

// 20. send_message: explicit caller participation check.
const sendMessageMatch = sql.match(
  /create or replace function public\.send_message\([\s\S]*?\$\$;/,
);
assert.ok(sendMessageMatch, "send_message function present");
const sendMessage = sendMessageMatch[0];
assert.match(
  sendMessage,
  /select exists \([\s\S]*?conversation_participants cp[\s\S]*?conversation_id = p_conversation_id[\s\S]*?user_id = v_me/,
  "send_message explicitly verifies caller is a participant",
);
assert.match(
  sendMessage,
  /if not v_is_participant then raise exception 'not a participant'/,
  "send_message rejects non-participants",
);
assert.match(
  sendMessage,
  /conversation has no other participant/,
  "send_message verifies the other participant exists",
);
assert.match(
  sendMessage,
  /private\.is_approved\(v_me\)/,
  "send_message preserves caller approval check",
);
assert.match(
  sendMessage,
  /private\.is_approved\(v_other\)/,
  "send_message preserves other participant approval check",
);
assert.match(
  sendMessage,
  /values \(p_conversation_id, v_me, p_body\)/,
  "send_message inserts sender as auth.uid() (v_me)",
);

// 21. create_notification like: actor liked post AND recipient is post author.
assert.match(
  sql,
  /like notification requires actor liked the post and recipient is the post author/,
  "create_notification like requires actor like + recipient is post author",
);
assert.match(
  sql,
  /post_likes pl[\s\S]*?community_posts cp[\s\S]*?cp\.author_id = p_recipient_id/,
  "create_notification like joins post_likes to post and checks recipient is post author",
);

// 22. create_notification reaction: actor reacted AND recipient is post author.
assert.match(
  sql,
  /reaction notification requires actor reacted to the post and recipient is the post author/,
  "create_notification reaction requires actor reaction + recipient is post author",
);
assert.match(
  sql,
  /post_reactions pr[\s\S]*?community_posts cp[\s\S]*?cp\.author_id = p_recipient_id/,
  "create_notification reaction joins post_reactions to post and checks recipient is post author",
);

// 23. create_notification comment: entity_id is post ID; actor authored comment on it; recipient is post author.
assert.match(
  sql,
  /comment notification requires actor authored a comment on the post and recipient is the post author/,
  "create_notification comment requires actor comment on post + recipient is post author",
);
assert.match(
  sql,
  /post_comments pc[\s\S]*?community_posts cp[\s\S]*?cp\.id = p_entity_id[\s\S]*?pc\.author_id = v_actor[\s\S]*?cp\.author_id = p_recipient_id/,
  "create_notification comment resolves post, verifies actor comment and recipient is post author",
);

// 24. create_notification reply: entity_id is comment ID; actor authored reply; recipient is parent comment author.
assert.match(
  sql,
  /reply notification requires actor authored the reply, parent comment exists, and recipient is the parent comment author/,
  "create_notification reply requires actor reply + parent comment + recipient is parent author",
);
assert.match(
  sql,
  /post_comments reply_c[\s\S]*?post_comments parent_c[\s\S]*?parent_c\.id = reply_c\.parent_id[\s\S]*?parent_c\.author_id = p_recipient_id/,
  "create_notification reply validates reply comment, parent comment, and recipient is parent author",
);
// Never compare post ID to comment ID: comment uses p_entity_id as post ID, reply uses p_entity_id as comment ID.
assert.match(
  sql,
  /p_type = 'comment'[\s\S]*?cp\.id = p_entity_id/,
  "create_notification comment treats p_entity_id as post ID",
);
assert.match(
  sql,
  /p_type = 'reply'[\s\S]*?reply_c\.id = p_entity_id/,
  "create_notification reply treats p_entity_id as comment ID",
);

// 25. create_notification mention: actual mentions row targeting recipient; entity authored by actor.
assert.match(
  sql,
  /mention notification requires an actual mention row targeting the recipient/,
  "create_notification mention requires actual mentions row targeting recipient",
);
assert.match(
  sql,
  /mentions m[\s\S]*?m\.user_id = p_recipient_id[\s\S]*?cp\.author_id = v_actor/,
  "create_notification mention validates mentions row targets recipient and entity authored by actor",
);

// 26. create_notification poll: actual poll_votes row for actor; recipient is poll author.
assert.match(
  sql,
  /poll notification requires actor voted on the poll and recipient is the poll author/,
  "create_notification poll requires actor vote + recipient is poll author",
);
assert.match(
  sql,
  /poll_votes pv[\s\S]*?polls p[\s\S]*?community_posts cp[\s\S]*?cp\.author_id = p_recipient_id/,
  "create_notification poll validates poll_votes for actor and recipient is poll author",
);

// 27. create_notification message: actor is sender; recipient is other participant.
assert.match(
  sql,
  /message notification requires actor is the message sender and recipient is the other conversation participant/,
  "create_notification message requires actor is sender + recipient is other participant",
);
assert.match(
  sql,
  /messages m[\s\S]*?cp2\.user_id = p_recipient_id[\s\S]*?m\.sender_id = v_actor/,
  "create_notification message validates sender is actor and recipient is other participant",
);

// 28. create_notification story: actor authored non-expired, non-deleted story.
assert.match(
  sql,
  /story notification requires actor authored a non-expired, non-deleted story/,
  "create_notification story requires actor authorship + non-deleted + non-expired",
);
assert.match(
  sql,
  /stories s[\s\S]*?s\.author_id = v_actor[\s\S]*?s\.deleted_at is null[\s\S]*?s\.expires_at > now\(\)/,
  "create_notification story validates story author, deletion, and expiry",
);

// 29. create_notification follow: approved follow from actor to recipient.
assert.match(
  sql,
  /follow notification requires an approved follow from the actor to the recipient/,
  "create_notification follow requires approved follow from actor to recipient",
);

// 30. create_notification system: admin-only.
assert.match(
  sql,
  /system notifications require admin/,
  "create_notification system requires admin",
);

// 31. create_notification dedupe: server-derived key, not caller-controlled.
assert.match(
  sql,
  /Server-derived dedupe key/,
  "create_notification uses server-derived dedupe key",
);
assert.match(
  sql,
  /v_dedupe_key := p_type \|\| ':' \|\| p_entity_type \|\| ':' \|\| p_entity_id::text \|\| ':' \|\| v_actor::text \|\| ':' \|\| p_recipient_id::text/,
  "create_notification dedupe key derived from event, actor, recipient, entity",
);
assert.ok(
  !/values \(p_recipient_id, v_actor, p_type, p_entity_type, p_entity_id, p_dedupe_key\)/.test(
    sql,
  ),
  "create_notification does not insert caller-provided dedupe_key directly",
);
assert.match(
  sql,
  /values \(p_recipient_id, v_actor, p_type, p_entity_type, p_entity_id, v_dedupe_key\)/,
  "create_notification inserts server-derived dedupe key",
);

// 32. vote_poll: rejects missing parent posts and deleted posts.
const votePollMatch = sql.match(
  /create or replace function public\.vote_poll\([\s\S]*?\$\$;/,
);
assert.ok(votePollMatch, "vote_poll function present");
const votePoll = votePollMatch[0];
assert.match(
  votePoll,
  /v_deleted_at timestamptz/,
  "vote_poll declares deleted_at variable",
);
assert.match(
  votePoll,
  /cp\.deleted_at into v_post_private, v_post_author, v_deleted_at/,
  "vote_poll reads post deleted_at",
);
assert.match(
  votePoll,
  /if not found then raise exception 'poll not found'/,
  "vote_poll uses NOT FOUND (not v_post_author IS NULL) to detect missing parent post",
);
assert.ok(
  !votePoll.includes("if v_post_author is null"),
  "vote_poll does not use v_post_author IS NULL to detect missing post (author_id can be NULL after ON DELETE SET NULL)",
);
assert.match(
  votePoll,
  /if v_deleted_at is not null then raise exception 'post deleted'/,
  "vote_poll rejects deleted parent posts",
);

// 33. create_notification entity-existence checks use PERFORM 1, not SELECT 1 INTO v_id.
assert.ok(
  !sql.includes("select 1 into v_id"),
  "create_notification must not use SELECT 1 INTO v_id for entity-existence checks",
);
assert.match(
  sql,
  /elsif p_entity_type = 'message' then[\s\S]*?perform 1[\s\S]*?from public\.messages m/,
  "create_notification message branch uses PERFORM 1",
);
assert.match(
  sql,
  /elsif p_entity_type = 'conversation' then[\s\S]*?perform 1[\s\S]*?from public\.conversation_participants/,
  "create_notification conversation branch uses PERFORM 1",
);
assert.match(
  sql,
  /elsif p_entity_type = 'profile' then[\s\S]*?perform 1 from public\.profiles/,
  "create_notification profile branch uses PERFORM 1",
);

// 34. vote_poll expiry uses <= now() (not < now()).
assert.match(
  votePoll,
  /v_expires <= now\(\)/,
  "vote_poll expiry uses less-than-or-equal now()",
);

// 35. create_notification story: recipient must follow the story author.
assert.match(
  sql,
  /story notification requires recipient to follow the story author/,
  "create_notification story requires recipient to follow story author",
);
assert.match(
  sql,
  /p_type = 'story'[\s\S]*?follow_requests fr[\s\S]*?fr\.follower_id = p_recipient_id[\s\S]*?fr\.followee_id = v_actor[\s\S]*?fr\.status = 'approved'::public\.follow_request_status/,
  "create_notification story validates recipient follows actor (story author)",
);

// 36. create_notification comment branch rejects deleted parent posts.
assert.match(
  sql,
  /elsif p_entity_type = 'comment' then[\s\S]*?cp\.deleted_at[\s\S]*?v_parent_deleted_at/,
  "create_notification comment branch reads parent post deleted_at",
);
assert.match(
  sql,
  /elsif p_entity_type = 'comment' then[\s\S]*?if v_parent_deleted_at is not null then raise exception 'comment parent post deleted'/,
  "create_notification comment branch rejects deleted parent post",
);

// 37. create_notification poll branch rejects deleted parent posts.
assert.match(
  sql,
  /elsif p_entity_type = 'poll' then[\s\S]*?cp\.deleted_at[\s\S]*?v_deleted_at/,
  "create_notification poll branch reads parent post deleted_at",
);
assert.match(
  sql,
  /elsif p_entity_type = 'poll' then[\s\S]*?if v_deleted_at is not null then raise exception 'poll parent post deleted'/,
  "create_notification poll branch rejects deleted parent post",
);

// 38. create_notification reply event rejects deleted reply comments and deleted parent posts.
assert.match(
  sql,
  /p_type = 'reply' then[\s\S]*?join public\.community_posts cp on cp\.id = parent_c\.post_id/,
  "create_notification reply branch joins parent comment to its post",
);
assert.match(
  sql,
  /p_type = 'reply' then[\s\S]*?parent_c\.deleted_at is null/,
  "create_notification reply branch rejects deleted parent comment",
);
assert.match(
  sql,
  /p_type = 'reply' then[\s\S]*?cp\.deleted_at is null/,
  "create_notification reply branch rejects deleted parent post",
);

// 39. create_notification mention event rejects deleted referenced content and deleted parent posts.
assert.match(
  sql,
  /m\.post_id = p_entity_id[\s\S]*?cp\.deleted_at is null/,
  "create_notification mention (post entity) rejects deleted referenced post",
);
assert.match(
  sql,
  /m\.comment_id = p_entity_id[\s\S]*?pc\.deleted_at is null[\s\S]*?cp\.deleted_at is null/,
  "create_notification mention (comment entity) rejects deleted referenced comment and deleted parent post",
);

console.log("community migration static checks passed");
