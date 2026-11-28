import { useEffect, useState } from "react";
import { avatarInitials, getAvatarUrl } from "@/lib/avatars";
import { cn } from "@/lib/utils";

interface Props {
  /** Storage key, external URL, or a local public asset path such as /images/... */
  path?: string | null;
  name: string;
  className?: string;
  /**
   * Render the supplied asset as-is: no CSS frame, border, glow or overlay.
   * Used for winner images that already ship with their own ornate frame.
   */
  plain?: boolean;
}

const isDirectSrc = (p: string) => p.startsWith("/") || p.startsWith("http");

/**
 * Winner portrait. By default it sits in a premium 4:5 frame: metallic gold
 * outer border, dark inner mat, bevel lighting and a restrained golden glow.
 * With `plain` the supplied image is displayed untouched at its own aspect
 * ratio. Both modes fall back to a tasteful initials plate when no photo is
 * available or the image fails to load.
 */
export function WinnerPortrait({ path, name, className, plain }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    if (!path) {
      setUrl(null);
      return;
    }
    if (isDirectSrc(path)) {
      setUrl(path);
      return;
    }
    void getAvatarUrl(path).then((u) => {
      if (alive) setUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [path]);

  const showPhoto = Boolean(url) && !failed;

  if (plain) {
    return (
      <figure className={cn("relative mx-auto w-full", className)}>
        {showPhoto ? (
          <img
            src={url ?? undefined}
            alt={`${name}, PRC D'OR winner`}
            width={1023}
            height={1538}
            loading="lazy"
            onError={() => setFailed(true)}
            className="block h-auto w-full"
          />
        ) : (
          <div className="flex aspect-[2/3] w-full items-center justify-center rounded-lg bg-black/60 ring-1 ring-white/10">
            <span className="font-display text-4xl text-gold-gradient">
              {avatarInitials(name)}
            </span>
          </div>
        )}
      </figure>
    );
  }

  return (
    <figure
      className={cn(
        "group relative mx-auto w-full max-w-[320px] transition-transform duration-300 ease-out hover:-translate-y-1",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 -z-10 rounded-[2rem] bg-[radial-gradient(ellipse_at_50%_45%,color-mix(in_oklab,var(--gold)_38%,transparent),transparent_70%)] opacity-40 blur-xl transition-opacity duration-300 group-hover:opacity-70"
      />
      <div className="relative aspect-[4/5] w-full rounded-[14px] bg-[linear-gradient(155deg,#f9ecc4_0%,#dcb84e_16%,#a8842a_34%,#f3dfa0_50%,#c99d31_66%,#8a6a1e_84%,#ecd894_100%)] shadow-[0_16px_36px_-18px_rgba(0,0,0,0.95),0_0_16px_-8px_rgba(212,160,23,0.5)] transition-shadow duration-300 group-hover:shadow-[0_22px_46px_-18px_rgba(0,0,0,0.95),0_0_28px_-6px_rgba(212,160,23,0.72)]">
        <div
          aria-hidden="true"
          className="absolute inset-[3px] rounded-[11px] bg-black shadow-[inset_0_1px_0_rgba(255,255,255,0.16),inset_0_3px_14px_rgba(0,0,0,0.9)]"
        />
        <div className="absolute inset-[8px] overflow-hidden rounded-[6px] bg-[#060606] ring-1 ring-black/70">
          {showPhoto ? (
            <img
              src={url ?? undefined}
              alt={`${name}, PRC D'OR winner`}
              loading="lazy"
              onError={() => setFailed(true)}
              className="h-full w-full object-cover object-top"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(ellipse_at_50%_38%,rgba(212,160,23,0.18),transparent_68%)]">
              <span className="font-display text-5xl text-gold-gradient">
                {avatarInitials(name)}
              </span>
            </div>
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.08)_0%,rgba(255,255,255,0)_26%,rgba(0,0,0,0)_64%,rgba(0,0,0,0.42)_100%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[6px] shadow-[inset_0_0_0_1px_rgba(212,160,23,0.25),inset_0_1px_0_rgba(255,255,255,0.12)]"
          />
        </div>
      </div>
    </figure>
  );
}
