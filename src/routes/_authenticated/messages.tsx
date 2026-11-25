import {
  createFileRoute,
  Outlet,
  useNavigate,
  useParams,
} from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  useConversations,
  subscribeToConversations,
  chatErrorMessage,
  type ConversationWithPartner,
} from "@/lib/use-chat";
import { cn } from "@/lib/utils";
import { MessageCircle, Search } from "lucide-react";

export const Route = createFileRoute("/_authenticated/messages")({
  head: () => ({ meta: [{ title: "Messages — PRC D'or" }] }),
  component: MessagesPage,
});

function isSameCalendarDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

/** Sidebar stamp: time today, weekday this week, otherwise a short date. */
function formatSidebarStamp(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (isSameCalendarDay(d, now)) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  const days = Math.round((now.getTime() - d.getTime()) / 86_400_000);
  if (days < 7) return d.toLocaleDateString([], { weekday: "short" });
  if (d.getFullYear() === now.getFullYear()) {
    return d.toLocaleDateString([], { day: "numeric", month: "short" });
  }
  return d.toLocaleDateString([], {
    day: "numeric",
    month: "short",
    year: "2-digit",
  });
}

function ConversationItem({
  conversation,
  isActive,
  isUnread,
  onSelect,
}: {
  conversation: ConversationWithPartner;
  isActive: boolean;
  isUnread: boolean;
  onSelect: (id: string) => void;
}) {
  const partner = conversation.partner;
  const name = partner?.nickname || partner?.full_name || "Unknown";
  const username = partner?.username;
  const lastMessage = conversation.last_message_preview ?? "No messages yet";
  const stamp = conversation.last_message_at
    ? formatSidebarStamp(conversation.last_message_at)
    : null;

  return (
    <button
      type="button"
      onClick={() => onSelect(conversation.id)}
      aria-current={isActive ? "true" : undefined}
      className={cn(
        "group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all duration-200",
        "focus-visible:ring-1 focus-visible:ring-gold/70 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none",
        isActive
          ? "bg-accent/70 shadow-[inset_0_0_0_1px_var(--gold)]"
          : "hover:bg-secondary/70",
      )}
    >
      <span className="relative shrink-0">
        <PlayerAvatar
          path={partner?.profile_image ?? null}
          name={name}
          className={cn(
            "h-10 w-10",
            isActive &&
              "ring-2 ring-[var(--gold)]/70 ring-offset-2 ring-offset-background",
          )}
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span
            className={cn(
              "truncate text-sm",
              isUnread ? "font-semibold text-foreground" : "font-medium",
            )}
          >
            {name}
          </span>
          {stamp && (
            <span
              className={cn(
                "ml-auto shrink-0 text-[10px] tabular-nums",
                isUnread ? "text-gold" : "text-muted-foreground/70",
              )}
            >
              {stamp}
            </span>
          )}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5">
          {username && (
            <span className="shrink-0 text-[11px] text-muted-foreground/60">
              @{username}
            </span>
          )}
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-xs",
              isUnread ? "text-foreground/80" : "text-muted-foreground",
            )}
          >
            {lastMessage}
          </span>
          {isUnread && (
            <span
              aria-label="Unread messages"
              className="h-2 w-2 shrink-0 rounded-full bg-gold shadow-[0_0_6px_var(--gold)]"
            />
          )}
        </span>
      </span>
    </button>
  );
}

function MessagesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [query, setQuery] = useState("");

  const conversationsQ = useConversations();

  // The split-pane right side is the matched child route. Read the child's
  // param non-strictly (Route.useParams only exposes this route's own strict
  // params) so we know whether to mount the thread or the empty state.
  const { conversationId } = useParams({ strict: false });

  // Realtime subscription for conversation list changes
  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeToConversations(user.id, () => {
      void qc.invalidateQueries({ queryKey: ["conversations"] });
    });
    return unsubscribe;
  }, [user, qc]);

  const isLoading = conversationsQ.isLoading && !conversationsQ.data;
  const error = conversationsQ.error;

  if (isLoading) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center text-muted-foreground">
        Loading messages…
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8 text-muted-foreground">
        <p>{chatErrorMessage(error, "Couldn't load conversations.")}</p>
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

  const conversations = conversationsQ.data ?? [];
  const trimmed = query.trim().toLowerCase();
  const filtered = trimmed
    ? conversations.filter((c) => {
        const name = (
          c.partner?.nickname ||
          c.partner?.full_name ||
          ""
        ).toLowerCase();
        const username = (c.partner?.username || "").toLowerCase();
        const preview = (c.last_message_preview || "").toLowerCase();
        return (
          name.includes(trimmed) ||
          username.includes(trimmed) ||
          preview.includes(trimmed)
        );
      })
    : conversations;

  return (
    <div className="flex min-h-0 flex-1 bg-background">
      {/* Left: conversation list */}
      <aside
        className={cn(
          "w-full shrink-0 flex-col border-r border-border/40 bg-background/40 md:w-[21rem] lg:w-[22rem]",
          conversationId ? "hidden md:flex" : "flex",
        )}
      >
        <header className="shrink-0 border-b border-border/40 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <MessageCircle className="h-4.5 w-4.5 text-gold" aria-hidden />
            <h2 className="font-display text-sm tracking-wide">Messages</h2>
          </div>
          <div className="relative mt-3">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground/70"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search conversations…"
              aria-label="Search conversations"
              className="h-9 rounded-lg border-border/50 bg-secondary/40 pl-9 text-sm focus-visible:border-gold/60 focus-visible:ring-1 focus-visible:ring-gold/50"
            />
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border/40 [&::-webkit-scrollbar]:w-1.5">
          {conversations.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full border border-gold/25 bg-gold/10">
                <MessageCircle className="h-5 w-5 text-gold" aria-hidden />
              </span>
              <h3 className="mt-3 text-sm font-medium">No conversations yet</h3>
              <p className="mt-1 text-xs text-muted-foreground/70">
                Start a conversation from any player&apos;s profile page.
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <Search
                className="h-8 w-8 text-muted-foreground/30"
                aria-hidden
              />
              <p className="mt-3 text-sm text-muted-foreground">
                No conversations match your search.
              </p>
            </div>
          ) : (
            filtered.map((c) => {
              const lastAt = c.last_message_at
                ? new Date(c.last_message_at)
                : null;
              const readAt = c.last_read_at ? new Date(c.last_read_at) : null;
              const isUnread =
                !!lastAt &&
                !!readAt &&
                lastAt > readAt &&
                c.last_message_sender_id !== user?.id;
              return (
                <ConversationItem
                  key={c.id}
                  conversation={c}
                  isActive={c.id === conversationId}
                  isUnread={isUnread}
                  onSelect={(id) =>
                    navigate({
                      to: "/messages/$conversationId",
                      params: { conversationId: id },
                    })
                  }
                />
              );
            })
          )}
        </div>
      </aside>

      {/* Right: selected conversation (child route), or the empty state */}
      <div
        className={cn(
          "min-w-0 flex-1 flex-col",
          conversationId ? "flex" : "hidden md:flex",
        )}
      >
        {conversationId ? (
          <Outlet />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-muted-foreground">
            <span className="flex h-14 w-14 items-center justify-center rounded-full border border-gold/25 bg-gold/10">
              <MessageCircle className="h-6 w-6 text-gold" aria-hidden />
            </span>
            <h3 className="text-sm font-medium">Select a conversation</h3>
            <p className="text-xs text-muted-foreground/70">
              Pick a conversation from the sidebar to start messaging.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
