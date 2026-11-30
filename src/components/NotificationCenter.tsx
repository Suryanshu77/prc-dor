import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Bell, CheckCheck, Megaphone } from "lucide-react";
import { cn } from "@/lib/utils";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  useNotifications,
  useUnreadNotificationCount,
  useMarkNotificationRead,
  useMarkAllNotificationsRead,
  subscribeToNotifications,
  notificationDescription,
  type EnrichedNotification,
} from "@/lib/use-notifications";
import { useIncomingFollowRequests, useDecideFollow } from "@/lib/use-follow";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.max(1, Math.floor(diff / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return new Date(iso).toLocaleDateString();
}

export default function NotificationCenter() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [broadcast, setBroadcast] = useState<EnrichedNotification | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const notifsQ = useNotifications();
  const unreadCount = useUnreadNotificationCount();
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const incomingRequests = useIncomingFollowRequests();
  const decideFollow = useDecideFollow();

  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeToNotifications(user.id, () => {
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    });
    return unsubscribe;
  }, [user, qc]);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node))
        setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const notifications = notifsQ.data ?? [];

  function findFollowRequestId(n: EnrichedNotification): string | null {
    if (n.type !== "follow_request" || !n.actor_id) return null;
    const match = (incomingRequests.data ?? []).find(
      (r) => r.follower_id === n.actor_id,
    );
    return match?.id ?? null;
  }

  async function openNotification(n: EnrichedNotification) {
    if (!n.read_at) {
      try {
        await markRead.mutateAsync(n.id);
      } catch {
        // ignore
      }
    }
    setOpen(false);

    if (n.type === "broadcast") {
      setBroadcast(n);
      return;
    }

    if (n.type === "message") {
      try {
        const { data } = await db
          .from("messages")
          .select("conversation_id")
          .eq("id", n.entity_id)
          .maybeSingle();
        const conversationId = data?.conversation_id;
        if (conversationId) {
          navigate({
            to: "/messages/$conversationId",
            params: { conversationId },
          });
          return;
        }
      } catch {
        // fall through
      }
      navigate({ to: "/messages" });
      return;
    }

    if (n.type === "follow_request" && n.actor?.username) {
      navigate({
        to: "/players/$username",
        params: { username: n.actor.username },
      });
      return;
    }

    if (n.actor?.username) {
      navigate({
        to: "/players/$username",
        params: { username: n.actor.username },
      });
    }
  }

  async function handleAccept(n: EnrichedNotification, e: React.MouseEvent) {
    e.stopPropagation();
    const requestId = findFollowRequestId(n);
    if (!requestId) {
      toast.error("This request is no longer pending.");
      return;
    }
    try {
      await decideFollow.mutateAsync({ requestId, decision: "approved" });
      if (!n.read_at) {
        await markRead.mutateAsync(n.id).catch(() => undefined);
      }
      void qc.invalidateQueries({ queryKey: ["follow-requests"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Couldn't accept the request.",
      );
    }
  }

  async function handleDecline(n: EnrichedNotification, e: React.MouseEvent) {
    e.stopPropagation();
    const requestId = findFollowRequestId(n);
    if (!requestId) {
      toast.error("This request is no longer pending.");
      return;
    }
    try {
      await decideFollow.mutateAsync({ requestId, decision: "rejected" });
      if (!n.read_at) {
        await markRead.mutateAsync(n.id).catch(() => undefined);
      }
      void qc.invalidateQueries({ queryKey: ["follow-requests"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Couldn't decline the request.",
      );
    }
  }

  if (!user) return null;

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative flex h-10 w-10 items-center justify-center rounded-full border border-gold/30 bg-gold/10 text-gold transition-colors hover:bg-gold/20"
        aria-label="Notifications"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-gold px-1 text-[11px] font-semibold text-background shadow-gold">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-96 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl glass-strong shadow-glow">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-gold">
              <Bell className="h-3 w-3" />
              Notifications
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <span className="rounded-full bg-gold/15 px-2 py-0.5 text-xs font-medium text-gold">
                  {unreadCount} new
                </span>
              )}
              {notifications.length > 0 && unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => markAll.mutate()}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-gold"
                >
                  <CheckCheck className="h-3 w-3" />
                  Mark all read
                </button>
              )}
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto">
            {notifsQ.isLoading ? (
              <div className="px-4 py-10 text-center text-sm text-muted-foreground">
                Loading notifications…
              </div>
            ) : notifsQ.isError ? (
              <div className="px-4 py-10 text-center text-sm text-muted-foreground">
                Couldn't load notifications.
                <div className="mt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void qc.invalidateQueries({ queryKey: ["notifications"] })
                    }
                  >
                    Try again
                  </Button>
                </div>
              </div>
            ) : notifications.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-muted-foreground">
                No notifications yet.
              </div>
            ) : (
              notifications.map((n) => {
                const isBroadcast = n.type === "broadcast";
                const name = isBroadcast
                  ? "PRC D'OR"
                  : n.actor?.nickname || n.actor?.full_name || "Someone";
                const isFollowRequest = n.type === "follow_request";
                const requestId = isFollowRequest
                  ? findFollowRequestId(n)
                  : null;
                const actionable = isFollowRequest && !!requestId;
                return (
                  <div
                    key={n.id}
                    className={cn(
                      "border-b border-border/40 px-4 py-3 transition-colors hover:bg-accent",
                      !n.read_at && "bg-gold/5",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => void openNotification(n)}
                      className="flex w-full items-start gap-3 text-left"
                    >
                      {isBroadcast ? (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold/15 text-gold">
                          <Megaphone className="h-4 w-4" />
                        </span>
                      ) : n.actor ? (
                        <PlayerAvatar
                          path={n.actor.profile_image}
                          name={name}
                          className="h-9 w-9 shrink-0"
                        />
                      ) : (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-gold">
                          <Bell className="h-4 w-4" />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">
                          {name}
                        </span>
                        <span
                          className={cn(
                            "block text-sm text-muted-foreground",
                            isBroadcast && "line-clamp-3 whitespace-pre-line",
                          )}
                        >
                          {notificationDescription(n)}
                        </span>
                        {isBroadcast && n.image_data && (
                          <img
                            src={n.image_data}
                            alt="Broadcast attachment"
                            className="mt-2 max-h-32 w-auto rounded-lg border border-border object-cover"
                          />
                        )}
                        <span className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                          {!n.read_at && (
                            <span className="h-1.5 w-1.5 rounded-full bg-gold" />
                          )}
                          {timeAgo(n.created_at)}
                        </span>
                      </span>
                    </button>

                    {actionable && (
                      <div className="mt-2 flex gap-2 pl-12">
                        <Button
                          size="sm"
                          onClick={(e) => void handleAccept(n, e)}
                          disabled={decideFollow.isPending}
                          className="h-8 bg-gold-gradient px-3 text-xs text-background hover:opacity-90"
                        >
                          Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={(e) => void handleDecline(n, e)}
                          disabled={decideFollow.isPending}
                          className="h-8 px-3 text-xs"
                        >
                          Decline
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      <Dialog
        open={broadcast !== null}
        onOpenChange={(next) => {
          if (!next) setBroadcast(null);
        }}
      >
        <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display text-xl text-gold">
              <Megaphone className="h-5 w-5" />
              PRC D'OR Announcement
            </DialogTitle>
            <DialogDescription>
              {broadcast ? timeAgo(broadcast.created_at) : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <p className="whitespace-pre-wrap text-sm text-foreground">
              {broadcast?.message}
            </p>
            {broadcast?.image_data && (
              <img
                src={broadcast.image_data}
                alt="Broadcast attachment"
                className="max-h-[60vh] w-full rounded-lg border border-border object-contain"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
