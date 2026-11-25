import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useAuth } from "@/lib/auth";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  useConversations,
  useMessages,
  useSendMessage,
  useMarkConversationRead,
  subscribeToConversationMessages,
  chatErrorMessage,
  type MessageRow,
} from "@/lib/use-chat";
import { cn } from "@/lib/utils";
import {
  MessageCircle,
  ArrowLeft,
  Send,
  Loader2,
  BadgeCheck,
} from "lucide-react";

export const Route = createFileRoute(
  "/_authenticated/messages/$conversationId",
)({
  head: () => ({ meta: [{ title: "Messages — PRC D'or" }] }),
  component: ConversationPage,
});

const MAX_BODY_LENGTH = 5000;
const AUTO_GROW_MAX_PX = 128;

function dayKey(d: Date): string {
  return d.toDateString();
}

function formatDaySeparator(d: Date): string {
  const now = new Date();
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getTime() - 86_400_000));
  const key = dayKey(d);
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";
  return d.toLocaleDateString([], {
    day: "numeric",
    month: "short",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function DateSeparator({ label }: { label: string }) {
  return (
    <div className="my-4 flex items-center gap-3">
      <span className="h-px flex-1 bg-border/40" aria-hidden />
      <span className="rounded-full border border-gold/25 bg-gold/10 px-3 py-1 text-[10px] font-medium tracking-[0.18em] text-gold uppercase">
        {label}
      </span>
      <span className="h-px flex-1 bg-border/40" aria-hidden />
    </div>
  );
}

function MessageBubble({
  message,
  isSender,
  grouped,
}: {
  message: MessageRow;
  isSender: boolean;
  grouped: boolean;
}) {
  const isDeleted = message.deleted_for_everyone_at !== null;
  const isEdited = message.edited_at !== null;

  return (
    <div
      className={cn(
        "flex flex-col",
        isSender ? "items-end" : "items-start",
        grouped ? "mt-1" : "mt-3",
      )}
    >
      <div
        className={cn(
          "max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm break-words whitespace-pre-wrap",
          isSender
            ? "rounded-tr-sm bg-gold-gradient text-background"
            : "rounded-tl-sm border border-border/40 bg-secondary/70 text-foreground/90",
        )}
      >
        {isDeleted ? (
          <span className="text-muted-foreground italic">[deleted]</span>
        ) : (
          message.body
        )}
        {isEdited && (
          <span className="ml-1.5 text-[10px] opacity-70">edited</span>
        )}
      </div>
    </div>
  );
}

function ConversationPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { conversationId } = Route.useParams();

  const conversationsQ = useConversations();
  const activeConversation = conversationsQ.data?.find(
    (c) => c.id === conversationId,
  );
  const messagesQ = useMessages({
    conversationId,
    partnerId: activeConversation?.partner?.id,
  });
  const sendMessage = useSendMessage();
  const markConversationRead = useMarkConversationRead();

  useEffect(() => {
    if (!conversationId) return;
    void markConversationRead.mutate(conversationId);
    // markConversationRead comes from useMutation and is not referentially stable;
    // re-running this effect on every render would repeatedly mark the conversation
    // read and flood the backend with RPC calls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastConversationRef = useRef<string | undefined>(undefined);

  // Auto-scroll: instant when the conversation changes, smooth when new
  // messages arrive and the user is already near the bottom.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const switched = lastConversationRef.current !== conversationId;
    lastConversationRef.current = conversationId;
    const data = messagesQ.data;
    const last = data?.[data.length - 1];
    const isOwn = !!user && !!last && last.sender_id === user.id;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 150;
    if (switched || isOwn || nearBottom) {
      if (switched) {
        el.scrollTop = el.scrollHeight;
      } else {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      }
    }
  }, [messagesQ.data, conversationId, user]);

  // Realtime subscription for new messages
  useEffect(() => {
    if (!conversationId) return;
    const unsubscribe = subscribeToConversationMessages(
      conversationId,
      (message) => {
        qc.setQueryData<MessageRow[]>(["messages", conversationId], (old) => {
          if (!old) return [message];
          if (old.some((m) => m.id === message.id)) return old;
          return [...old, message].sort(
            (a, b) =>
              new Date(a.created_at).getTime() -
              new Date(b.created_at).getTime(),
          );
        });
        void qc.invalidateQueries({ queryKey: ["conversations"] });
      },
    );
    return unsubscribe;
  }, [conversationId, qc]);

  // Reset the composer draft when switching conversations
  useEffect(() => {
    setDraft("");
    const el = textareaRef.current;
    if (el) el.style.height = "auto";
  }, [conversationId]);

  const adjustTextareaHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, AUTO_GROW_MAX_PX)}px`;
  };

  const submitDraft = () => {
    const body = draft.trim();
    if (!body || sendMessage.isPending) return;
    void sendMessage
      .mutateAsync({ conversationId, body })
      .then(() => {
        setDraft("");
        requestAnimationFrame(adjustTextareaHeight);
      })
      .catch(() => {
        // Error toast already shown by hook
      });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Ignore IME composition (e.g. CJK input) and Shift+Enter (newline).
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitDraft();
    }
  };

  if (!user) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center text-muted-foreground">
        Not authenticated.
      </div>
    );
  }

  if (conversationsQ.isLoading && !conversationsQ.data) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center text-muted-foreground">
        Loading conversations…
      </div>
    );
  }

  if (conversationsQ.error) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8 text-muted-foreground">
        <p>
          {chatErrorMessage(
            conversationsQ.error,
            "Couldn't load conversations.",
          )}
        </p>
        <Button
          variant="outline"
          onClick={() => {
            void qc.invalidateQueries({ queryKey: ["conversations"] });
          }}
        >
          Try again
        </Button>
      </div>
    );
  }

  if (!activeConversation) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8 text-muted-foreground">
        <MessageCircle
          className="h-12 w-12 text-muted-foreground/30"
          aria-hidden
        />
        <h3 className="text-sm font-medium">Conversation not found</h3>
        <Button variant="outline" onClick={() => navigate({ to: "/messages" })}>
          Back to conversations
        </Button>
      </div>
    );
  }

  const messages = messagesQ.data ?? [];
  const partner = activeConversation.partner;
  const name = partner?.nickname || partner?.full_name || "Unknown";
  const username = partner?.username;
  const currentUserId = user.id;
  const isLoading = messagesQ.isLoading && !messagesQ.data;

  if (messagesQ.error) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8 text-muted-foreground">
        <p>{chatErrorMessage(messagesQ.error, "Couldn't load messages.")}</p>
        <Button
          variant="outline"
          onClick={() => {
            void qc.invalidateQueries({
              queryKey: ["messages", conversationId],
            });
          }}
        >
          Try again
        </Button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center text-muted-foreground">
        Loading messages…
      </div>
    );
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      {/* Header: identity + approved badge, subtle border */}
      <header className="flex shrink-0 items-center gap-3 border-b border-border/50 bg-background/60 px-4 py-3 backdrop-blur">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate({ to: "/messages" })}
          aria-label="Back to conversations"
          className="-ml-2 h-8 w-8 shrink-0 rounded-full p-0 text-muted-foreground hover:text-foreground md:hidden"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <PlayerAvatar
          path={partner?.profile_image ?? null}
          name={name}
          className="h-10 w-10 shrink-0 ring-1 ring-[var(--gold)]/40 ring-offset-2 ring-offset-background"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-medium">{name}</span>
            {username && (
              <span className="hidden truncate text-xs text-muted-foreground sm:inline">
                @{username}
              </span>
            )}
          </div>
          <span className="mt-0.5 inline-flex w-fit items-center gap-1 rounded-full border border-gold/25 bg-gold/10 px-2 py-0.5 text-[10px] font-medium tracking-wider text-gold uppercase">
            <BadgeCheck className="h-3 w-3" aria-hidden />
            Approved member
          </span>
        </div>
      </header>

      {/* Message history: the only scrolling region */}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-3 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border/40 [&::-webkit-scrollbar]:w-1.5"
      >
        {messages.length === 0 ? (
          <div className="flex min-h-full flex-col items-center justify-center gap-2 px-6 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full border border-gold/25 bg-gold/10">
              <MessageCircle className="h-6 w-6 text-gold" aria-hidden />
            </span>
            <p className="mt-2 text-sm font-medium">No messages yet</p>
            <p className="text-xs text-muted-foreground/70">
              Say hello to {name}
              {username ? ` (@${username})` : ""} to get started.
            </p>
          </div>
        ) : (
          messages.map((m, i) => {
            const created = new Date(m.created_at);
            const prev = messages[i - 1];
            const next = messages[i + 1];
            const isSender = m.sender_id === currentUserId;
            const showDay =
              !prev || dayKey(new Date(prev.created_at)) !== dayKey(created);
            // Same-sender consecutive messages are visually grouped; the
            // clock stamp only appears at the end of a run.
            const grouped =
              !!prev &&
              prev.sender_id === m.sender_id &&
              dayKey(new Date(prev.created_at)) === dayKey(created);
            const groupEnd =
              !next ||
              next.sender_id !== m.sender_id ||
              dayKey(new Date(next.created_at)) !== dayKey(created);

            return (
              <div key={m.id}>
                {showDay && (
                  <DateSeparator label={formatDaySeparator(created)} />
                )}
                <MessageBubble
                  message={m}
                  isSender={isSender}
                  grouped={grouped}
                />
                {groupEnd && (
                  <div
                    className={cn(
                      "mt-1 px-1 text-[10px] tabular-nums text-muted-foreground/50",
                      isSender ? "text-right" : "text-left",
                    )}
                  >
                    {formatClock(m.created_at)}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Composer: pinned to the bottom, never scrolls with history */}
      <div className="shrink-0 border-t border-border/50 bg-background/60 px-3 py-3 backdrop-blur">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitDraft();
          }}
          className="flex items-end gap-2"
        >
          <Textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              adjustTextareaHeight();
            }}
            onKeyDown={handleKeyDown}
            placeholder="Write a message..."
            aria-label="Message"
            rows={1}
            maxLength={MAX_BODY_LENGTH}
            disabled={sendMessage.isPending}
            className="min-h-0 max-h-32 flex-1 resize-none rounded-xl border-border/50 bg-secondary/40 px-3.5 py-2.5 text-sm placeholder:text-muted-foreground/60 focus-visible:border-gold/60 focus-visible:ring-1 focus-visible:ring-gold/50"
          />
          <Button
            type="submit"
            disabled={sendMessage.isPending || !draft.trim()}
            aria-label="Send message"
            className="h-10 w-10 shrink-0 rounded-xl bg-gold-gradient text-background hover:opacity-90 disabled:opacity-50"
          >
            {sendMessage.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Send className="h-4 w-4" aria-hidden />
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}
