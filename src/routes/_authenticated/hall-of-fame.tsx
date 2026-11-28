import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { WinnerPortrait } from "@/components/WinnerPortrait";

/**
 * Supplied winner photographs served from /public. Matched on year AND winner
 * name so the asset is never applied to a different winner's row.
 */
const SUPPLIED_PORTRAITS: { year: number; name: string; src: string }[] = [
  {
    year: 2026,
    name: "Divyansh Tiwari",
    src: "/images/hall-of-fame/2026-divyansh-tiwari-framed.png",
  },
];

function suppliedPortrait(year: number, name: string | null | undefined) {
  if (!name) return null;
  const hit = SUPPLIED_PORTRAITS.find(
    (p) =>
      p.year === year &&
      p.name.localeCompare(name, undefined, { sensitivity: "base" }) === 0,
  );
  return hit?.src ?? null;
}

export const Route = createFileRoute("/_authenticated/hall-of-fame")({
  head: () => ({ meta: [{ title: "Hall of Fame — PRC D'or" }] }),
  component: HallOfFame,
});

function HallOfFame() {
  const hofQ = useQuery({
    queryKey: ["hof"],
    queryFn: async () => {
      const { data } = await supabase
        .from("hall_of_fame")
        .select("*, winner:winner_id(profile_image, full_name, position)")
        .order("year", { ascending: false });
      return data ?? [];
    },
  });

  const entries = hofQ.data ?? [];

  return (
    <div className="space-y-8">
      <header className="text-center">
        <div className="text-xs uppercase tracking-[0.2em] text-gold">
          Hall of Fame
        </div>
        <h1 className="font-display text-5xl text-gold-gradient">
          Legends of PRC
        </h1>
        <p className="mt-2 text-muted-foreground">
          Every PRC D'or winner, immortalised.
        </p>
      </header>

      {entries.length === 0 ? (
        <div className="rounded-2xl glass-strong p-12 text-center text-muted-foreground">
          No winners crowned yet. The first chapter is about to be written.
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((e) => {
            const w = e.winner as {
              profile_image: string | null;
              full_name: string;
              position: string | null;
            } | null;
            const supplied = suppliedPortrait(e.year, e.winner_name);
            const img = supplied ?? w?.profile_image ?? e.winner_image;
            return (
              <div
                key={e.id}
                className="relative overflow-hidden rounded-2xl glass-strong px-6 py-8 text-center shadow-gold transition hover:-translate-y-1"
              >
                <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-[var(--gold)] opacity-20 blur-3xl" />

                <div className="relative text-[10px] uppercase tracking-[0.4em] text-gold-soft">
                  PRC D&apos;OR
                </div>
                <div className="relative mt-1 font-display text-4xl text-gold-gradient">
                  {e.year}
                </div>

                <WinnerPortrait
                  path={img}
                  name={e.winner_name}
                  plain={Boolean(supplied)}
                  className="mt-6"
                />

                <div className="relative mt-6 font-display text-2xl uppercase leading-tight tracking-[0.06em] text-gold-gradient">
                  {e.winner_name}
                </div>
                {w?.position && (
                  <div className="mt-1.5 text-[11px] uppercase tracking-[0.3em] text-muted-foreground">
                    {w.position}
                  </div>
                )}
                {e.total_points && (
                  <div className="mt-3 text-sm uppercase tracking-[0.22em] text-gold">
                    {e.total_points} points
                  </div>
                )}

                <div className="mt-5 inline-flex items-center rounded-full border border-[var(--gold)]/40 bg-[var(--gold)]/10 px-4 py-1.5 text-[9px] uppercase tracking-[0.3em] text-gold">
                  PRC D&apos;OR Winner
                </div>

                {e.notes && (
                  <p className="mx-auto mt-4 max-w-xs text-xs italic text-muted-foreground">
                    {e.notes}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
