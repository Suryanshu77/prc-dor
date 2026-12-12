import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Heart, Share2, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/talks")({
  head: () => ({ meta: [{ title: "PRC D'OR TALKS — PRC D'or" }] }),
  component: TalksPage,
});

interface TalkEpisode {
  id: string;
  episode: string;
  title: string;
  thumbnail: string;
  driveUrl: string;
}

const EPISODES: TalkEpisode[] = [
  {
    id: "dor-talk-1",
    episode: "EPISODE 01",
    title: "PRC D'OR TALKS — Episode 1",
    thumbnail: "/images/prc-dor-talks/episode-1.png",
    driveUrl:
      "https://drive.google.com/file/d/1NTHOdjfFPxHtd7GXLah8rmj5X_r1acrk/view?usp=sharing",
  },
  {
    id: "episode-2",
    episode: "EPISODE 02",
    title: "PRC D'OR TALKS — Episode 2",
    thumbnail: "/images/prc-dor-talks/episode-2.png",
    driveUrl:
      "https://drive.google.com/file/d/1JpT-hQQMa5zsYR29Ywu83s7Bvupj1Kpn/view?usp=sharing",
  },
];

function EpisodeCard({ episode }: { episode: TalkEpisode }) {
  return (
    <a
      href={episode.driveUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="flex flex-col items-center gap-3 w-full"
    >
      <div
        className={cn(
          "relative w-full aspect-video rounded-xl overflow-hidden border border-[var(--gold)]/20 bg-[#0a0a0a] transition-all hover:border-[var(--gold)]/50 hover:shadow-gold/20",
        )}
      >
        <img
          src={episode.thumbnail}
          alt={`${episode.title} thumbnail`}
          className="w-full h-full object-cover block"
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <Play className="h-12 w-12 text-gold bg-black/40 rounded-full p-2 hover:bg-black/60 transition" />
        </div>
        <div className="absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-black/80 via-transparent to-transparent">
          <span className="text-xs font-bold tracking-wider text-gold">
            {episode.episode}
          </span>
        </div>
      </div>
      <h3 className="font-medium text-foreground text-center">
        {episode.title}
      </h3>
    </a>
  );
}

function TalkEpisodeControls({ episode }: { episode: TalkEpisode }) {
  const { user } = useAuth();
  const qc = useQueryClient();

  const countQuery = useQuery({
    queryKey: ["talk-like-count", episode.id],
    queryFn: async (): Promise<number> => {
      const { data, error } = await supabase.rpc("get_talk_like_count", {
        _episode_id: episode.id,
      });
      if (error) {
        console.error("[talk] failed to load like count", error);
        return 0;
      }
      return Number(data ?? 0);
    },
  });

  const myLikeQuery = useQuery({
    queryKey: ["talk-my-like", episode.id, user?.id],
    enabled: !!user,
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await supabase
        .from("talk_likes")
        .select("user_id")
        .eq("episode_id", episode.id)
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) {
        console.error("[talk] failed to load my like status", error);
        return false;
      }
      return !!data;
    },
  });

  const toggleLike = useMutation({
    mutationFn: async (shouldLike: boolean): Promise<void> => {
      if (!user) throw new Error("Not authenticated");
      if (shouldLike) {
        const { error } = await supabase
          .from("talk_likes")
          .insert({ episode_id: episode.id, user_id: user.id });
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("talk_likes")
          .delete()
          .eq("episode_id", episode.id)
          .eq("user_id", user.id);
        if (error) throw error;
      }
    },
    onMutate: async (shouldLike) => {
      await qc.cancelQueries({ queryKey: ["talk-like-count", episode.id] });
      await qc.cancelQueries({
        queryKey: ["talk-my-like", episode.id, user?.id],
      });

      const prevCount = qc.getQueryData<number>([
        "talk-like-count",
        episode.id,
      ]);
      const prevMyLike = qc.getQueryData<boolean>([
        "talk-my-like",
        episode.id,
        user?.id,
      ]);

      qc.setQueryData(
        ["talk-like-count", episode.id],
        (old: number | undefined) => Number(old ?? 0) + (shouldLike ? 1 : -1),
      );
      qc.setQueryData(["talk-my-like", episode.id, user?.id], shouldLike);

      return { prevCount, prevMyLike };
    },
    onError: (_error, _shouldLike, context) => {
      if (context?.prevCount !== undefined) {
        qc.setQueryData(["talk-like-count", episode.id], context.prevCount);
      }
      if (context?.prevMyLike !== undefined) {
        qc.setQueryData(
          ["talk-my-like", episode.id, user?.id],
          context.prevMyLike,
        );
      }
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["talk-like-count", episode.id] });
      void qc.invalidateQueries({
        queryKey: ["talk-my-like", episode.id, user?.id],
      });
    },
  });

  const count = countQuery.data ?? 0;
  const isLiked = myLikeQuery.data ?? false;
  const [heartScale, setHeartScale] = useState(1);
  const [shareScale, setShareScale] = useState(1);
  const [shareChecked, setShareChecked] = useState(false);
  const [countPulse, setCountPulse] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mql.matches);
    const onChange = () => setReducedMotion(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    setCountPulse((p) => p + 1);
  }, [count]);

  const handleLike = async () => {
    if (!user) {
      toast.error("Please log in to like episodes.");
      return;
    }
    if (!reducedMotion) setHeartScale(1.35);
    try {
      await toggleLike.mutateAsync(!isLiked);
    } finally {
      if (!reducedMotion) {
        setTimeout(() => setHeartScale(1), 200);
      } else {
        setHeartScale(1);
      }
    }
  };

  const handleShare = async () => {
    setShareChecked(false);
    if (!reducedMotion) setShareScale(0.9);
    try {
      await navigator.clipboard.writeText(episode.driveUrl);
      toast.success("Link copied successfully!");
      setShareChecked(true);
      if (!reducedMotion) {
        setTimeout(() => setShareScale(1.05), 60);
        setTimeout(() => setShareScale(1), 160);
      } else {
        setShareScale(1);
      }
      setTimeout(() => setShareChecked(false), 1500);
    } catch {
      toast.error("Failed to copy link. Please try again.");
      if (!reducedMotion) setTimeout(() => setShareScale(1), 160);
      else setShareScale(1);
    }
  };

  const isDisabled = !user;

  const likeBase =
    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium border transition-colors duration-200 transition-transform duration-200 active:scale-95";
  const likeStyles = cn(
    likeBase,
    isDisabled
      ? "border-[var(--gold)]/30 text-muted-foreground/50 bg-black/20 cursor-not-allowed"
      : isLiked
        ? "border-destructive/50 text-destructive bg-destructive/20"
        : "border-[var(--gold)]/30 text-muted-foreground bg-black/20",
    !isDisabled && isLiked
      ? "hover:bg-destructive/30 hover:border-destructive/60"
      : !isDisabled && !isLiked
        ? "hover:bg-destructive/10 hover:border-destructive/40 hover:text-destructive"
        : "",
    !reducedMotion && !isDisabled && "hover:-translate-y-0.5",
  );

  const shareStyles = cn(
    "inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-sm font-medium border transition-colors duration-200 transition-transform duration-200 active:scale-95",
    "border-[var(--gold)]/30 text-spectrum-1 bg-black/20",
    !reducedMotion
      ? "hover:bg-spectrum-1/10 hover:border-spectrum-1/50 hover:-translate-y-0.5"
      : "hover:bg-spectrum-1/10 hover:border-spectrum-1/50",
  );

  const heartIcon = cn(
    "w-4 h-4 shrink-0 transition-all duration-200",
    !reducedMotion && heartScale !== 1 && `scale-[${heartScale}]`,
    isLiked
      ? "fill-current text-destructive stroke-none"
      : "fill-none stroke-current stroke-2 text-muted-foreground",
  );

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleLike}
          disabled={isDisabled}
          aria-label={isLiked ? "Unlike episode" : "Like episode"}
          aria-pressed={isLiked}
          className={likeStyles}
          title={isDisabled ? "Log in to like episodes" : undefined}
        >
          <Heart className={heartIcon} />
          <span
            className={cn(
              "transition-transform duration-150 font-medium",
              !reducedMotion && countPulse % 2 === 1 && "scale-110",
              isDisabled
                ? "text-muted-foreground/50"
                : isLiked
                  ? "text-destructive"
                  : "text-muted-foreground",
            )}
          >
            {count}
          </span>
        </button>

        <button
          type="button"
          onClick={handleShare}
          aria-label="Copy episode link"
          className={shareStyles}
        >
          {shareChecked ? (
            <Check className="w-4 h-4 shrink-0 text-spectrum-1" />
          ) : (
            <Share2
              className={cn(
                "w-4 h-4 shrink-0 text-spectrum-1",
                !reducedMotion && shareScale !== 1 && `scale-[${shareScale}]`,
              )}
            />
          )}
        </button>
      </div>
    </div>
  );
}

function TalksPage() {
  return (
    <div className="space-y-8">
      <header className="text-center">
        <h1 className="font-display text-5xl text-gold-gradient">
          PRC D'OR TALKS
        </h1>
        <p className="mt-2 text-muted-foreground">
          Conversations. Opinions. Football.
        </p>
      </header>

      <div className="grid gap-8 sm:grid-cols-1 lg:grid-cols-2 xl:grid-cols-2">
        {EPISODES.map((episode) => (
          <div
            key={episode.id}
            className="flex flex-col items-center gap-3 w-full"
          >
            <EpisodeCard episode={episode} />
            <TalkEpisodeControls episode={episode} />
          </div>
        ))}
      </div>

      {EPISODES.length === 0 && (
        <div className="rounded-2xl glass-strong p-12 text-center text-muted-foreground">
          No episodes available yet.
        </div>
      )}
    </div>
  );
}
