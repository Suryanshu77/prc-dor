import { useEffect, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  MessageCircle,
  UserPlus,
  UserRoundSearch,
  Users,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/lib/auth";

const STORAGE_KEY_PREFIX = "prc-dor:players-onboarding-dismissed:";
const dismissedInSession = new Set<string>();

const FEATURES = [
  { icon: UserRoundSearch, label: "Explore Profiles" },
  { icon: UserPlus, label: "Follow Members" },
  { icon: MessageCircle, label: "Connect Through Messages" },
];

function storageKey(userId: string) {
  return `${STORAGE_KEY_PREFIX}${userId}`;
}

function hasDismissed(userId: string) {
  if (dismissedInSession.has(userId)) return true;
  try {
    if (typeof localStorage === "undefined") return false;
    return localStorage.getItem(storageKey(userId)) === "1";
  } catch {
    return false;
  }
}

function dismissFor(userId: string) {
  dismissedInSession.add(userId);
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(storageKey(userId), "1");
  } catch {
    return;
  }
}

export function PlayersOnboardingPopup() {
  const { user } = useAuth();
  const userId = user?.id;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!userId || hasDismissed(userId)) return;
    setOpen(true);
  }, [userId]);

  const dismiss = () => {
    if (userId) dismissFor(userId);
    setOpen(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) dismiss();
      }}
    >
      <DialogPortal>
        <DialogOverlay className="bg-background/85 backdrop-blur-sm" />
        <DialogPrimitive.Content className="players-onboarding-popup glass-strong duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl p-0 text-center shadow-glow outline-none">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 -top-28 h-56 bg-[var(--gold)] opacity-20 blur-3xl"
          />

          <DialogPrimitive.Close asChild>
            <button
              type="button"
              aria-label="Close"
              className="absolute right-3 top-3 z-10 rounded-full p-2 text-muted-foreground transition hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" />
            </button>
          </DialogPrimitive.Close>

          <div className="relative flex flex-col items-center px-6 pb-7 pt-9 sm:px-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gold-gradient text-background shadow-gold">
              <Users className="h-6 w-6" />
            </div>

            <DialogTitle className="mt-4 font-display text-2xl leading-tight text-gold-gradient sm:text-3xl">
              More than just players.
            </DialogTitle>
            <p className="mt-1.5 text-[11px] uppercase tracking-[0.28em] text-gold-soft">
              Meet the PRC D&apos;OR community.
            </p>

            <DialogDescription className="mt-4 text-sm leading-relaxed text-muted-foreground">
              Click on any member&apos;s account to explore their profile,
              follow them and start a conversation.
            </DialogDescription>

            <div className="mt-6 grid w-full grid-cols-3 gap-2">
              {FEATURES.map(({ icon: Icon, label }) => (
                <div
                  key={label}
                  className="flex flex-col items-center gap-2 rounded-2xl border border-[var(--gold)]/20 bg-secondary/50 px-2 py-3"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--gold)]/10 text-gold">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="text-center text-[10px] font-medium leading-tight text-foreground/90 sm:text-xs">
                    {label}
                  </span>
                </div>
              ))}
            </div>

            <Button
              size="lg"
              className="mt-7 w-full bg-gold-gradient text-background shadow-gold hover:opacity-90"
              onClick={dismiss}
            >
              Got it, let&apos;s explore
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}
