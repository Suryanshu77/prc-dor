import { createFileRoute } from "@tanstack/react-router";
import { Play } from "lucide-react";
import { cn } from "@/lib/utils";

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
          <EpisodeCard key={episode.id} episode={episode} />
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
