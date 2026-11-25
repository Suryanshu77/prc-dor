import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";

/* ------------------------------------------------------------------ */
/* Local types (Supabase types.ts is auto-generated and does not yet    */
/* include the Community Phase 1 chat tables). These mirror the DDL   */
/* in src/supabase/migrations/20261113150000_community_phase1.sql.     */
/* ------------------------------------------------------------------ */

export interface ConversationRow {
  id: string;
  user_low: string;
  user_high: string;
  created_at: string;
  last_message_at: string | null;
}

export interface ConversationParticipantRow {
  conversation_id: string;
  user_id: string;
  joined_at: string;
  last_read_at: string | null;
  archived_at: string | null;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  deleted_for_everyone_at: string | null;
}

export interface ConversationWithPartner extends ConversationRow {
  partner: {
    id: string;
    full_name: string;
    nickname: string | null;
    username: string;
    profile_image: string | null;
  } | null;
  last_message_preview: string | null;
  last_message_at: string | null;
  /** Current user's participant row last_read_at (unread detection). */
  last_read_at: string | null;
  /** sender_id of the most recent message (ignore own messages when unread). */
  last_message_sender_id: string | null;
}

/* ------------------------------------------------------------------ */
/* Error message helper                                               */
/* ------------------------------------------------------------------ */

export function chatErrorMessage(error: unknown, fallback: string): string {
  const message =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message)
      : "";
  if (/^not authenticated/i.test(message)) return "Not authenticated.";
  if (/^not approved/i.test(message))
    return "Your account is awaiting approval.";
  if (/^not a participant/i.test(message))
    return "You are not a participant in this conversation.";
  if (/^cannot message self/i.test(message))
    return "You cannot message yourself.";
  if (/^target not approved/i.test(message))
    return "This member is not accepting messages.";
  if (/^blocked/i.test(message)) return "You cannot message this member.";
  if (/^conversation has no other participant/i.test(message)) {
    return "This conversation has no other participant.";
  }
  if (/^invalid body length/i.test(message))
    return "Message must be between 1 and 5000 characters.";
  return message || fallback;
}

/* ------------------------------------------------------------------ */
/* Supabase client with chat table types                              */
/* ------------------------------------------------------------------ */
/* The auto-generated types.ts does not include Community Phase 1 chat
 * tables. Cast through `as any` for table/RPC calls that the generated
 * types don't know about. This is safe because the backend schema is
 * defined in the migration and verified against production.             */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/* ------------------------------------------------------------------ */
/* Conversations                                                      */
/* ------------------------------------------------------------------ */

export function useConversations() {
  const { user } = useAuth();
  const enabled = !!user;

  return useQuery({
    queryKey: ["conversations", user?.id],
    enabled,
    queryFn: async (): Promise<ConversationWithPartner[]> => {
      if (!user) return [];

      // 1. Fetch conversations where the current user is a participant.
      //    NULL comparisons must use .is(); .eq("archived_at", null) emits
      //    archived_at=eq.null, which PostgREST casts to a timestamptz literal
      //    "null" and rejects with HTTP 400.
      const { data: participants, error: participantsError } = await db
        .from("conversation_participants")
        .select("conversation_id, last_read_at")
        .eq("user_id", user.id)
        .is("archived_at", null);

      if (participantsError) {
        // Surface the real PostgREST response (message/details/hint/code)
        // instead of collapsing it into a generic toast.
        console.error(
          "[chat] failed to load conversation participants",
          participantsError,
        );
        throw participantsError;
      }

      const readAtByConv = new Map<string, string | null>();
      (participants ?? []).forEach(
        (p: { conversation_id: string; last_read_at: string | null }) => {
          readAtByConv.set(p.conversation_id, p.last_read_at);
        },
      );
      const conversationIds = [...readAtByConv.keys()];
      if (conversationIds.length === 0) return [];

      // 2. Fetch the conversations themselves.
      const { data: conversations, error: conversationsError } = await db
        .from("conversations")
        .select("id, user_low, user_high, created_at, last_message_at")
        .in("id", conversationIds)
        .order("last_message_at", { ascending: false, nullsFirst: false });

      if (conversationsError) {
        console.error(
          "[chat] failed to load conversations",
          conversationsError,
        );
        throw conversationsError;
      }

      const rows = (conversations ?? []) as ConversationRow[];
      if (rows.length === 0) return [];

      // 3. Determine the other participant for each conversation.
      const partnerIds = [
        ...new Set(
          rows.flatMap((r) => [r.user_low, r.user_high]).filter(Boolean),
        ),
      ];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, nickname, username, profile_image")
        .in("id", partnerIds);
      const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

      // 4. Fetch the last message preview for each conversation.
      const { data: lastMessages } = await db
        .from("messages")
        .select(
          "conversation_id, body, created_at, sender_id, deleted_for_everyone_at",
        )
        .in("conversation_id", conversationIds)
        .order("created_at", { ascending: false });

      const lastMsgByConv = new Map<
        string,
        {
          body: string | null;
          created_at: string | null;
          sender_id: string | null;
        }
      >();
      (lastMessages ?? []).forEach(
        (m: {
          conversation_id: string;
          body: string | null;
          created_at: string;
          sender_id: string;
          deleted_for_everyone_at: string | null;
        }) => {
          if (!lastMsgByConv.has(m.conversation_id)) {
            lastMsgByConv.set(m.conversation_id, {
              body: m.deleted_for_everyone_at ? null : m.body,
              created_at: m.created_at,
              sender_id: m.sender_id,
            });
          }
        },
      );

      return rows.map((r) => {
        const partnerId = r.user_low === user.id ? r.user_high : r.user_low;
        const last = lastMsgByConv.get(r.id);
        return {
          ...r,
          partner: partnerId
            ? ((byId.get(partnerId) as ConversationWithPartner["partner"]) ??
              null)
            : null,
          last_message_preview: last?.body ?? null,
          last_message_at: last?.created_at ?? r.last_message_at ?? null,
          last_read_at: readAtByConv.get(r.id) ?? null,
          last_message_sender_id: last?.sender_id ?? null,
        };
      });
    },
  });
}

/* ------------------------------------------------------------------ */
/* Messages for a single conversation                                 */
/* ------------------------------------------------------------------ */

export interface UseMessagesOptions {
  conversationId: string | undefined;
  partnerId: string | undefined;
}

export function useMessages({ conversationId, partnerId }: UseMessagesOptions) {
  const { user } = useAuth();
  const enabled = !!user && !!conversationId;

  return useQuery({
    queryKey: ["messages", conversationId],
    enabled,
    queryFn: async (): Promise<MessageRow[]> => {
      if (!user || !conversationId) return [];

      const { data, error } = await db
        .from("messages")
        .select(
          "id, conversation_id, sender_id, body, created_at, edited_at, deleted_for_everyone_at",
        )
        .eq("conversation_id", conversationId)
        .is("deleted_for_everyone_at", null)
        .order("created_at", { ascending: true });

      if (error) {
        console.error("[chat] failed to load messages", error);
        throw error;
      }

      return (data ?? []) as MessageRow[];
    },
  });
}

/* ------------------------------------------------------------------ */
/* Send message mutation                                              */
/* ------------------------------------------------------------------ */

export function useSendMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      conversationId,
      body,
    }: {
      conversationId: string;
      body: string;
    }): Promise<string> => {
      const { data, error } = await db.rpc("send_message", {
        p_conversation_id: conversationId,
        p_body: body,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (_messageId, { conversationId }) => {
      // Invalidate messages and conversations so the new message appears.
      void qc.invalidateQueries({ queryKey: ["messages", conversationId] });
      void qc.invalidateQueries({ queryKey: ["conversations"] });
    },
    onError: (error) => {
      toast.error(chatErrorMessage(error, "Couldn't send the message."));
    },
  });
}

/* ------------------------------------------------------------------ */
/* Create conversation mutation                                       */
/* ------------------------------------------------------------------ */

export function useCreateConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (otherUserId: string): Promise<string> => {
      const { data, error } = await db.rpc("create_conversation", {
        p_other: otherUserId,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["conversations"] });
    },
    onError: (error) => {
      toast.error(chatErrorMessage(error, "Couldn't start the conversation."));
    },
  });
}

/* ------------------------------------------------------------------ */
/* Realtime subscription                                              */
/* ------------------------------------------------------------------ */

/**
 * Subscribe to new messages in a conversation. Returns an unsubscribe
 * function. Callers must pass a callback to handle inserted messages.
 */
export function subscribeToConversationMessages(
  conversationId: string,
  onNewMessage: (message: MessageRow) => void,
): () => void {
  const channel = db
    .channel(`chat:messages:${conversationId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "messages",
        filter: `conversation_id=eq.${conversationId}`,
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (payload: any) => {
        const message = payload.new as MessageRow;
        onNewMessage(message);
      },
    )
    .subscribe();

  return () => {
    db.removeChannel(channel);
  };
}

/**
 * Subscribe to conversation list changes (new conversation created,
 * last_message_at updated). Returns an unsubscribe function.
 */
export function subscribeToConversations(
  userId: string,
  onChange: () => void,
): () => void {
  const channel = db
    .channel(`chat:conversations:${userId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "conversations",
        filter: null,
      },
      () => {
        onChange();
      },
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "conversations",
        filter: null,
      },
      () => {
        onChange();
      },
    )
    .subscribe();

  return () => {
    db.removeChannel(channel);
  };
}
/* ------------------------------------------------------------------ */
/* Unread message count                                                */
/* ------------------------------------------------------------------ */

export function useUnreadMessageCount() {
  const { user } = useAuth();
  const enabled = !!user;

  return useQuery({
    queryKey: ["unread-message-count", user?.id],
    enabled,
    queryFn: async (): Promise<number> => {
      if (!user) return 0;
      const { data, error } = await db.rpc("get_unread_message_count", {});
      if (error) {
        console.error("[chat] failed to load unread message count", error);
        throw error;
      }
      return Number(data ?? 0);
    },
  });
}

export function useMarkConversationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (conversationId: string): Promise<void> => {
      const { error } = await db.rpc("mark_conversation_read", {
        p_conversation_id: conversationId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["unread-message-count"] });
      void qc.invalidateQueries({ queryKey: ["conversations"] });
    },
    onError: (error) => {
      console.error("[chat] failed to mark conversation read", error);
    },
  });
}

let unreadMessageChannelCounter = 0;

export function subscribeToUnreadMessages(
  userId: string,
  onChange: () => void,
): () => void {
  const channelName = `chat:unread:${userId}:${++unreadMessageChannelCounter}`;
  const channel = db
    .channel(channelName)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "messages",
      },
      () => {
        onChange();
      },
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "conversation_participants",
        filter: `user_id=eq.${userId}`,
      },
      () => {
        onChange();
      },
    )
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "conversation_participants",
        filter: `user_id=eq.${userId}`,
      },
      () => {
        onChange();
      },
    )
    .subscribe();

  return () => {
    db.removeChannel(channel);
  };
}
