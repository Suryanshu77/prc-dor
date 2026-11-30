import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export interface NotificationRow {
  id: string;
  recipient_id: string;
  actor_id: string | null;
  type: string;
  entity_type: string;
  entity_id: string;
  read_at: string | null;
  created_at: string;
  dedupe_key: string | null;
  message: string | null;
  image_data: string | null;
}

export interface NotificationActor {
  id: string;
  full_name: string;
  nickname: string | null;
  username: string;
  profile_image: string | null;
}

export interface EnrichedNotification extends NotificationRow {
  actor: NotificationActor | null;
}

export function useNotifications() {
  const { user } = useAuth();
  const enabled = !!user;

  return useQuery({
    queryKey: ["notifications", user?.id],
    enabled,
    queryFn: async (): Promise<EnrichedNotification[]> => {
      if (!user) return [];

      const { data: rows, error } = await db
        .from("notifications")
        .select("*")
        .eq("recipient_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);

      if (error) {
        console.error("[notifications] failed to load notifications", error);
        throw error;
      }

      const list = (rows ?? []) as NotificationRow[];
      const actorIds = [
        ...new Set(list.map((n) => n.actor_id).filter(Boolean)),
      ] as string[];

      let actorMap = new Map<string, NotificationActor>();
      if (actorIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, full_name, nickname, username, profile_image")
          .in("id", actorIds);
        actorMap = new Map(
          (profiles ?? []).map((p: NotificationActor) => [p.id, p]),
        );
      }

      return list.map((n) => ({
        ...n,
        actor: n.actor_id ? (actorMap.get(n.actor_id) ?? null) : null,
      }));
    },
  });
}

export function useUnreadNotificationCount() {
  const q = useNotifications();
  return (q.data ?? []).filter((n) => !n.read_at).length;
}

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (notificationId: string): Promise<void> => {
      const { error } = await db.rpc("mark_notification_read", {
        p_notification_id: notificationId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (error) => {
      console.error("[notifications] mark read failed", error);
    },
  });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<void> => {
      const { error } = await db.rpc("mark_all_notifications_read", {});
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (error) => {
      console.error("[notifications] mark all read failed", error);
      toast.error("Couldn't mark notifications as read.");
    },
  });
}

export function notificationDescription(n: EnrichedNotification): string {
  const name = n.actor?.nickname || n.actor?.full_name || "Someone";
  switch (n.type) {
    case "message":
      return `${name} sent you a message.`;
    case "follow_request":
      return `${name} requested to follow you.`;
    case "follow":
      return `${name} started following you.`;
    case "like":
      return `${name} liked your post.`;
    case "reaction":
      return `${name} reacted to your post.`;
    case "comment":
      return `${name} commented on your post.`;
    case "reply":
      return `${name} replied to your comment.`;
    case "mention":
      return `${name} mentioned you.`;
    case "story":
      return `${name} posted a story.`;
    case "poll":
      return `${name} voted in your poll.`;
    case "broadcast":
      return n.message ?? "Announcement from PRC D'OR.";
    case "system":
      return "System notification.";
    default:
      return "New notification.";
  }
}

// Monotonic counter so every subscription gets a unique channel name. Reusing
// a name would hand back an already-subscribed channel and crash when .on()
// is called after .subscribe() (React Strict Mode / multiple bell instances).
let notificationChannelCounter = 0;

export function subscribeToNotifications(
  userId: string,
  onChange: () => void,
): () => void {
  const channelName = `notifications:${userId}:${++notificationChannelCounter}`;
  const channel = db
    .channel(channelName)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "notifications",
        filter: `recipient_id=eq.${userId}`,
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
