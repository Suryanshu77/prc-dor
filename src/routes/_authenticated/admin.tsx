import AdminLayout from "@/components/admin/AdminLayout";
import BroadcastSection from "@/components/admin/BroadcastSection";
import VoteAuditSection from "@/components/admin/VoteAuditSection";
import FinalRankingSection from "@/components/admin/FinalRankingSection";
import { deletePlayer } from "@/lib/admin-delete-player.server";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/auth";
import { positionGroup, positionGroupPlural } from "@/lib/position-group";
import {
  SPECIAL_AWARD_KEY_ORDER,
  compareSpecialAwardKeys,
  isPositionGroupAward,
} from "@/lib/special-awards";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { toast } from "sonner";
import {
  Shield,
  Crown,
  RotateCcw,
  Trash2,
  Plus,
  Trophy,
  Award,
  Medal,
  X,
  UserCheck,
  UserX,
  Inbox,
  Lock,
  Unlock,
  Eye,
  EyeOff,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type RegistrationStatus = Database["public"]["Enums"]["voter_approval_status"];

type RegistrationRow =
  Database["public"]["Functions"]["admin_list_registration_requests"]["Returns"][number];

const adminSearchSchema = z.object({
  reg: z.enum(["pending", "approved", "rejected"]).optional(),
});

export const Route = createFileRoute("/_authenticated/admin")({
  validateSearch: adminSearchSchema,
  head: () => ({ meta: [{ title: "Admin — PRC D'or" }] }),
  component: AdminPage,
});

function AdminPage() {
  const { isAdmin, loading } = useAuth();
  const { reg } = Route.useSearch();

  if (loading) return null;

  if (!isAdmin) return <Navigate to="/dashboard" />;

  return (
    <AdminLayout>
      <div className="space-y-10">
        <header>
          <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-gold">
            <Shield className="h-3 w-3" />
            Admin
          </div>

          <h1 className="font-display text-4xl">Control room</h1>
        </header>

        <BroadcastSection />

        <RegistrationsSection initialTab={reg ?? "pending"} />

        <PeriodSection />

        <VoteAuditSection />

        <FinalRankingSection />

        <SpecialAwardsSection />

        <PlayersSection />

        <HallOfFameSection />
      </div>
    </AdminLayout>
  );
}

function RegistrationsSection({
  initialTab,
}: {
  initialTab: RegistrationStatus;
}) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<RegistrationStatus>(initialTab);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [decide, setDecide] = useState<{
    row: RegistrationRow;
    decision: "approved" | "rejected";
  } | null>(null);
  const [reason, setReason] = useState("");

  const listQ = useQuery({
    queryKey: ["admin-registrations", tab],
    queryFn: async () => {
      const { data, error } = await supabase.rpc(
        "admin_list_registration_requests",
        { _status: tab },
      );
      if (error) {
        console.error("[admin] failed to load registrations", error);
        toast.error("Couldn't load registration requests.", {
          id: "admin-registrations",
        });
        return [] as RegistrationRow[];
      }
      return (data ?? []) as RegistrationRow[];
    },
  });

  async function confirmDecide() {
    if (!decide || busyId) return;
    setBusyId(decide.row.user_id);
    try {
      const { error } = await supabase.rpc("admin_decide_registration", {
        _user_id: decide.row.user_id,
        _decision: decide.decision,
        _reason:
          decide.decision === "rejected"
            ? reason.trim() || undefined
            : undefined,
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(
        decide.decision === "approved"
          ? `Approved ${decide.row.display_name}`
          : `Rejected ${decide.row.display_name}`,
      );
      setDecide(null);
      setReason("");
      qc.invalidateQueries({ queryKey: ["admin-registrations"] });
    } finally {
      setBusyId(null);
    }
  }

  const countsQ = useQuery({
    queryKey: ["admin-registrations-counts"],
    queryFn: async () => {
      const statuses: RegistrationStatus[] = [
        "pending",
        "approved",
        "rejected",
      ];
      const results = await Promise.all(
        statuses.map(async (s) => {
          const { data, error } = await supabase.rpc(
            "admin_list_registration_requests",
            { _status: s },
          );
          if (error) return [s, 0] as const;
          return [s, (data ?? []).length] as const;
        }),
      );
      return Object.fromEntries(results) as Record<RegistrationStatus, number>;
    },
  });

  const rows = listQ.data ?? [];
  const counts = countsQ.data;

  return (
    <section className="glass-strong rounded-2xl p-6">
      <h2 className="mb-1 flex items-center gap-2 font-display text-2xl">
        <Inbox className="h-5 w-5 text-gold" /> Registrations
      </h2>
      <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
        Approve or reject new accounts. Pending voters cannot submit ballots
        until approved; rejected accounts stay blocked with no self-service
        reapply.
      </p>

      <Tabs value={tab} onValueChange={(v) => setTab(v as RegistrationStatus)}>
        <TabsList>
          <TabsTrigger value="pending">
            Pending{counts ? ` (${counts.pending})` : ""}
          </TabsTrigger>
          <TabsTrigger value="approved">
            Approved{counts ? ` (${counts.approved})` : ""}
          </TabsTrigger>
          <TabsTrigger value="rejected">
            Rejected{counts ? ` (${counts.rejected})` : ""}
          </TabsTrigger>
        </TabsList>

        {(["pending", "approved", "rejected"] as RegistrationStatus[]).map(
          (status) => (
            <TabsContent key={status} value={status}>
              {listQ.isLoading ? (
                <div className="py-6 text-sm text-muted-foreground">
                  Loading…
                </div>
              ) : rows.length === 0 ? (
                <div className="py-6 text-sm text-muted-foreground">
                  No {status} registrations.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs uppercase tracking-[0.15em] text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">Account</th>
                        <th className="px-3 py-2">Email</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Reason</th>
                        <th className="px-3 py-2">Decided</th>
                        <th className="px-3 py-2"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr
                          key={r.user_id}
                          className="border-t border-border/30"
                        >
                          <td className="px-3 py-2 font-medium">
                            {r.display_name}
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">
                            {r.email ?? "—"}
                          </td>
                          <td className="px-3 py-2">
                            <Badge
                              variant={
                                r.status === "approved"
                                  ? "default"
                                  : r.status === "rejected"
                                    ? "destructive"
                                    : "secondary"
                              }
                            >
                              {r.status}
                            </Badge>
                          </td>
                          <td className="max-w-48 truncate px-3 py-2 text-muted-foreground">
                            {r.rejection_reason ?? "—"}
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">
                            {r.decided_at
                              ? new Date(r.decided_at).toLocaleString()
                              : "—"}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="inline-flex gap-1">
                              {status === "pending" && (
                                <>
                                  <Button
                                    size="sm"
                                    disabled={busyId !== null}
                                    onClick={() => {
                                      setReason("");
                                      setDecide({
                                        row: r,
                                        decision: "approved",
                                      });
                                    }}
                                  >
                                    <UserCheck className="mr-1 h-4 w-4" />
                                    Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    disabled={busyId !== null}
                                    onClick={() => {
                                      setReason("");
                                      setDecide({
                                        row: r,
                                        decision: "rejected",
                                      });
                                    }}
                                  >
                                    <UserX className="mr-1 h-4 w-4" />
                                    Reject
                                  </Button>
                                </>
                              )}
                              {status === "approved" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busyId !== null}
                                  onClick={() => {
                                    setReason("");
                                    setDecide({
                                      row: r,
                                      decision: "rejected",
                                    });
                                  }}
                                >
                                  <UserX className="mr-1 h-4 w-4" />
                                  Reject
                                </Button>
                              )}
                              {status === "rejected" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busyId !== null}
                                  onClick={() => {
                                    setReason("");
                                    setDecide({
                                      row: r,
                                      decision: "approved",
                                    });
                                  }}
                                >
                                  <UserCheck className="mr-1 h-4 w-4" />
                                  Approve
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </TabsContent>
          ),
        )}
      </Tabs>

      <AlertDialog
        open={decide !== null}
        onOpenChange={(open) => {
          if (!open && busyId === null) {
            setDecide(null);
            setReason("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {decide?.decision === "approved"
                ? "Approve this registration?"
                : "Reject this registration?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {decide?.decision === "approved" ? (
                <>
                  <span className="font-semibold text-foreground">
                    {decide.row.display_name}
                  </span>{" "}
                  will be allowed to submit ballots.
                </>
              ) : (
                <>
                  <span className="font-semibold text-foreground">
                    {decide?.row.display_name}
                  </span>{" "}
                  will be blocked from voting. They cannot reapply from the app
                  — only an admin can reverse this.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {decide?.decision === "rejected" && (
            <div className="space-y-2">
              <Label htmlFor="reject-reason">
                Reason (optional, shown to the user)
              </Label>
              <Textarea
                id="reject-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Suspicious activity"
                rows={3}
              />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyId !== null}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={busyId !== null}
              className={
                decide?.decision === "rejected"
                  ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  : undefined
              }
              onClick={(e) => {
                e.preventDefault();
                void confirmDecide();
              }}
            >
              {busyId !== null
                ? "Saving…"
                : decide?.decision === "approved"
                  ? "Approve"
                  : "Reject"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function PeriodSection() {
  const qc = useQueryClient();
  const periodsQ = useQuery({
    queryKey: ["periods"],
    queryFn: async () => {
      const { data } = await supabase
        .from("voting_periods")
        .select("*")
        .order("year", { ascending: false });
      return data ?? [];
    },
  });

  async function toggle(id: string, active: boolean) {
    if (active) {
      await supabase
        .from("voting_periods")
        .update({ is_active: false })
        .neq("id", "00000000-0000-0000-0000-000000000000");
    }
    await supabase
      .from("voting_periods")
      .update({ is_active: active })
      .eq("id", id);
    qc.invalidateQueries({ queryKey: ["periods"] });
    qc.invalidateQueries({ queryKey: ["active-period"] });
    toast.success("Updated");
  }

  async function toggleResultsVisibility(id: string, visible: boolean) {
    await supabase
      .from("voting_periods")
      .update({ results_visible: visible })
      .eq("id", id);
    qc.invalidateQueries({ queryKey: ["periods"] });
    qc.invalidateQueries({ queryKey: ["active-period"] });
    toast.success(
      visible ? "Live results now visible" : "Live results now hidden",
    );
  }

  async function resetVotes(id: string) {
    const { data, error } = await supabase.rpc("admin_reset_votes", {
      _period_id: id,
      _reason: "Votes reset from the admin dashboard",
    });
    if (error) toast.error(error.message);
    else {
      toast.success(`Votes reset (${data} ballot rows removed).`);
      qc.invalidateQueries();
    }
  }

  async function declareWinner(periodId: string) {
    const { data, error: resultsError } = await supabase.rpc(
      "get_period_results",
      { _period_id: periodId },
    );
    if (resultsError) {
      console.error("[admin] failed to load results", resultsError);
      return toast.error("Couldn't load results for this period.");
    }
    const winner = (data ?? [])[0];
    if (!winner) return toast.error("No results yet");
    const period = periodsQ.data?.find((p) => p.id === periodId);
    if (!period) return toast.error("Voting period not found.");

    const { error: periodError } = await supabase
      .from("voting_periods")
      .update({
        winner_id: winner.id,
        is_active: false,
        results_visible: true,
        results_published: true,
      })
      .eq("id", periodId);
    if (periodError) {
      console.error("[admin] failed to record the winner", periodError);
      return toast.error("Couldn't update the voting period.");
    }

    const { error: hofError } = await supabase.from("hall_of_fame").upsert(
      {
        year: period.year,
        winner_id: winner.id,
        winner_name: winner.full_name!,
        winner_image: winner.profile_image,
        total_points: winner.total_points,
      },
      { onConflict: "year" },
    );
    if (hofError) {
      console.error("[admin] failed to update hall of fame", hofError);
      return toast.error(
        "Voting period updated, but the Hall of Fame entry failed. Declare again to repair it.",
      );
    }

    toast.success(`${winner.full_name} crowned!`);
    qc.invalidateQueries();
  }

  return (
    <section className="glass-strong rounded-2xl p-6">
      <h2 className="mb-4 font-display text-2xl">Voting periods</h2>
      <div className="space-y-3">
        {(periodsQ.data ?? []).map((p) => (
          <div
            key={p.id}
            className="flex flex-wrap items-center gap-4 rounded-lg border border-border p-4"
          >
            <div className="flex-1">
              <div className="font-display text-lg">{p.title}</div>

              <div className="text-xs text-muted-foreground">
                Year {p.year} · ends{" "}
                {p.ends_at ? new Date(p.ends_at).toLocaleDateString() : "—"}
              </div>
            </div>

            <div className="flex items-center gap-2 text-sm">
              Active
              <Switch
                checked={p.is_active}
                onCheckedChange={(v) => toggle(p.id, v)}
              />
            </div>

            <div className="flex items-center gap-2 text-sm">
              Live Results
              <Switch
                checked={p.results_visible ?? false}
                onCheckedChange={(v) => toggleResultsVisibility(p.id, v)}
              />
            </div>

            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {p.is_active ? (
                <span className="flex items-center gap-1 text-green-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-green-400" />{" "}
                  OPEN
                </span>
              ) : (
                <span className="flex items-center gap-1 text-red-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-red-400" />{" "}
                  CLOSED
                </span>
              )}
              {" · "}
              {p.results_visible ? (
                <span className="flex items-center gap-1 text-green-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-green-400" />{" "}
                  VISIBLE
                </span>
              ) : (
                <span className="flex items-center gap-1 text-red-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-red-400" />{" "}
                  HIDDEN
                </span>
              )}
            </div>

            <Button
              size="sm"
              variant="outline"
              onClick={() => declareWinner(p.id)}
            >
              <Crown className="mr-1 h-4 w-4" />
              Declare winner
            </Button>

            <ResetButton
              onConfirm={() => resetVotes(p.id)}
              detail="This permanently deletes every vote for this edition, clears any approved final ranking, and is recorded in the audit log. Players can vote again."
            />
          </div>
        ))}
      </div>
    </section>
  );
}

function ResetButton({
  onConfirm,
  disabled,
  detail,
}: {
  onConfirm: () => void;
  disabled?: boolean;
  detail?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => setOpen(true)}
        disabled={disabled}
      >
        <RotateCcw className="mr-1 h-4 w-4" /> Reset votes
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset all votes?</AlertDialogTitle>
            <AlertDialogDescription>
              {detail ??
                "This permanently deletes every vote for this period. Players can vote again."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onConfirm}>Reset</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function PlayersSection() {
  const qc = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const playersQ = useQuery({
    queryKey: ["admin-players"],
    queryFn: async () => {
      const [{ data: profiles }, { data: emails }] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, full_name, position, jersey_number, profile_image")
          .order("full_name"),
        supabase.rpc("admin_list_player_emails"),
      ]);
      const emailMap = new Map(
        (emails ?? []).map((e: { id: string; email: string }) => [
          e.id,
          e.email,
        ]),
      );
      return (profiles ?? []).map((p) => ({
        ...p,
        email: emailMap.get(p.id) ?? "",
      }));
    },
  });

  async function confirmDelete() {
    const target = deleteTarget;
    if (!target || busyId !== null) return;
    setBusyId(target.id);
    try {
      const result = await deletePlayer({ data: { targetId: target.id } });
      if (result.ok) {
        toast.success(`${target.name} deleted`);
        setDeleteTarget(null);
        qc.invalidateQueries({ queryKey: ["admin-players"] });
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to delete player",
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="glass-strong rounded-2xl p-6">
      <h2 className="mb-4 font-display text-2xl">
        Players ({playersQ.data?.length ?? 0})
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-[0.15em] text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Player</th>
              <th className="px-3 py-2">Email</th>
              <th className="px-3 py-2">Position</th>
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {(playersQ.data ?? []).map((p) => (
              <tr key={p.id} className="border-t border-border/30">
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <PlayerAvatar
                      path={p.profile_image}
                      name={p.full_name}
                      className="h-8 w-8"
                    />
                    {p.full_name}
                  </div>
                </td>
                <td className="px-3 py-2 text-muted-foreground">{p.email}</td>
                <td className="px-3 py-2">{p.position}</td>
                <td className="px-3 py-2">{p.jersey_number ?? "—"}</td>
                <td className="px-3 py-2 text-right">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setDeleteTarget({ id: p.id, name: p.full_name })
                    }
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && busyId === null) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this player permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              The player{" "}
              <span className="font-semibold text-foreground">
                {deleteTarget?.name}
              </span>{" "}
              will be permanently removed from PRC D'or.
              <span className="mt-2 block">
                This will remove their PRC D'OR data and permanently delete
                their account. They will no longer be able to log in.
              </span>
            </AlertDialogDescription>
            <div className="mt-1 text-sm font-medium text-destructive">
              This action cannot be undone.
            </div>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyId !== null}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={busyId !== null}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
            >
              {busyId !== null ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function HallOfFameSection() {
  const qc = useQueryClient();
  const [year, setYear] = useState<number>(new Date().getFullYear() - 1);
  const [winner, setWinner] = useState("");
  const [points, setPoints] = useState<number | "">("");
  const [notes, setNotes] = useState("");

  async function add() {
    if (!winner || !year) return toast.error("Year and winner required");
    const { error } = await supabase.from("hall_of_fame").upsert(
      {
        year,
        winner_name: winner,
        total_points: points || null,
        notes: notes || null,
      },
      { onConflict: "year" },
    );
    if (error) toast.error(error.message);
    else {
      toast.success("Added to Hall of Fame");
      setWinner("");
      setPoints("");
      setNotes("");
      qc.invalidateQueries({ queryKey: ["hof"] });
    }
  }

  return (
    <section className="glass-strong rounded-2xl p-6">
      <h2 className="mb-4 font-display text-2xl">Hall of Fame</h2>
      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <Label>Year</Label>
          <Input
            type="number"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          />
        </div>
        <div className="sm:col-span-2">
          <Label>Winner name</Label>
          <Input value={winner} onChange={(e) => setWinner(e.target.value)} />
        </div>
        <div>
          <Label>Points</Label>
          <Input
            type="number"
            value={points}
            onChange={(e) =>
              setPoints(e.target.value ? Number(e.target.value) : "")
            }
          />
        </div>
        <div className="sm:col-span-4">
          <Label>Notes</Label>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
          />
        </div>
      </div>
      <Button
        className="mt-4 bg-gold-gradient text-background hover:opacity-90"
        onClick={add}
      >
        <Plus className="mr-1 h-4 w-4" /> Add entry
      </Button>
    </section>
  );
}

// Rows are typed locally: the generated Database types are regenerated by the
// Lovable/Supabase workflow after the special-awards migration is applied.
type SpecialAward = {
  id: string;
  voting_period_id: string;
  award_key:
    | "kopa"
    | "yashin"
    | "gerd_muller"
    | "socrates"
    | "best_midfielder"
    | "best_defender";
  title: string;
  description: string | null;
  eligibility_type: "all" | "by_position" | "max_age" | "by_position_group";
  eligibility_position: string | null;
  eligibility_position_group: string | null;
  eligibility_max_age: number | null;
  voting_open: boolean;
  results_visible: boolean;
};

type SpecialCandidate = {
  id: string;
  award_id: string;
  player_id: string;
  player: {
    id: string;
    full_name: string | null;
    position: string | null;
    jersey_number: number | null;
    profile_image: string | null;
  };
};

type SpecialPlayer = {
  id: string;
  full_name: string;
  position: string | null;
  jersey_number: number | null;
  profile_image: string | null;
  age: number | null;
};

// The explicit six-award allow-list, in lineup order. Mirrors the server-side
// _keys CONSTANT in admin_set_all_special_award_status.
const AWARD_KEYS: SpecialAward["award_key"][] = [...SPECIAL_AWARD_KEY_ORDER];

type MasterAction = "open" | "close" | "publish" | "hide";

const MASTER_ACTIONS: Record<
  MasterAction,
  {
    label: string;
    confirm: string;
    success: string;
    args: { _voting_open: boolean | null; _results_visible: boolean | null };
  }
> = {
  open: {
    label: "Open Voting for All",
    confirm: "Are you sure you want to open voting for all six Special Awards?",
    success: "Voting opened for all six Special Awards",
    args: { _voting_open: true, _results_visible: null },
  },
  close: {
    label: "Close Voting for All",
    confirm:
      "Are you sure you want to close voting for all six Special Awards?",
    success: "Voting closed for all six Special Awards",
    args: { _voting_open: false, _results_visible: null },
  },
  publish: {
    label: "Publish All Results",
    confirm:
      "Are you sure you want to publish results for all six Special Awards?",
    success: "Results published for all six Special Awards",
    args: { _voting_open: null, _results_visible: true },
  },
  hide: {
    label: "Hide All Results",
    confirm:
      "Are you sure you want to hide results for all six Special Awards?",
    success: "Results hidden for all six Special Awards",
    args: { _voting_open: null, _results_visible: false },
  },
};

function SpecialAwardsSection() {
  const qc = useQueryClient();

  const awardsQ = useQuery({
    queryKey: ["special-awards"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("special_awards")
        .select("*")
        .order("award_key");
      if (error) {
        console.error("[admin] failed to load special awards", error);
        toast.error("Couldn't load the special awards.", {
          id: "admin-special-awards",
        });
      }
      return data ?? [];
    },
  });

  const awards = (awardsQ.data ?? []) as SpecialAward[];

  // Same query key/shape as PeriodSection so the cache is shared.
  const periodsQ = useQuery({
    queryKey: ["periods"],
    queryFn: async () => {
      const { data } = await supabase
        .from("voting_periods")
        .select("*")
        .order("year", { ascending: false });
      return data ?? [];
    },
  });

  // Master-control scope: the six awards of the newest edition that has
  // special-award rows — exactly the rows the admin_set_all_special_award_status
  // RPC targets server-side, so the summary always matches the operation.
  const periods = (periodsQ.data ?? []) as { id: string; year: number }[];
  const knownPeriodIds = new Set(awards.map((a) => a.voting_period_id));
  // Mirrors the RPC's `ORDER BY p.year DESC, p.id` so the summary always
  // covers exactly the rows the master operation will update.
  const latestEdition = periods
    .filter((p) => knownPeriodIds.has(p.id))
    .sort(
      (a, b) => b.year - a.year || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )[0];
  const editionAwards = latestEdition
    ? awards.filter((a) => a.voting_period_id === latestEdition.id)
    : [];
  const scopeReady = !periodsQ.isLoading && editionAwards.length > 0;
  // The RPC raises unless all six keys exist in scope, so the master buttons
  // stay disabled while an edition is incomplete instead of failing on click.
  const scopeComplete = editionAwards.length === AWARD_KEYS.length;

  const votingAllOpen = editionAwards.every((a) => a.voting_open);
  const votingAllClosed = editionAwards.every((a) => !a.voting_open);
  const resultsAllVisible = editionAwards.every((a) => a.results_visible);
  const resultsAllHidden = editionAwards.every((a) => !a.results_visible);
  const votingStatus = votingAllOpen
    ? "All Voting Open"
    : votingAllClosed
      ? "All Voting Closed"
      : "Mixed Voting Status";
  const resultsStatus = resultsAllVisible
    ? "All Results Visible"
    : resultsAllHidden
      ? "All Results Hidden"
      : "Mixed Results Status";

  const [masterConfirm, setMasterConfirm] = useState<MasterAction | null>(null);
  const [masterBusy, setMasterBusy] = useState(false);

  async function runMaster(action: MasterAction) {
    if (masterBusy) return;
    const cfg = MASTER_ACTIONS[action];
    setMasterBusy(true);
    try {
      // Both args are always sent (JSON.stringify drops undefined keys and
      // PostgREST then cannot resolve the RPC); SQL NULL = leave unchanged.
      const { data, error } = await supabase.rpc(
        "admin_set_all_special_award_status",
        cfg.args,
      );
      if (error) {
        console.error("[admin] master status update failed", error);
        toast.error(error.message);
        return;
      }
      toast.success(
        `${cfg.success} (${data ?? editionAwards.length} awards updated)`,
      );
      // Refresh everything the six statuses feed: the admin overview, the
      // per-award cards, public results pages and the special ballot page.
      qc.invalidateQueries({ queryKey: ["special-awards"] });
      qc.invalidateQueries({ queryKey: ["special-award-stats"] });
      qc.invalidateQueries({ queryKey: ["special-results"] });
      qc.invalidateQueries({ queryKey: ["special-results-visible"] });
    } finally {
      setMasterBusy(false);
      setMasterConfirm(null);
    }
  }

  // Includes age for client-side eligibility previews; the server re-checks
  // the rule on every nomination (see admin_nominate_player).
  const playersQ = useQuery({
    queryKey: ["special-award-players"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, position, jersey_number, profile_image, age")
        .order("full_name");
      if (error) {
        console.error("[admin] failed to load players", error);
        toast.error("Couldn't load the players.", {
          id: "admin-special-players",
        });
      }
      return data ?? [];
    },
  });

  const statsQ = useQuery({
    queryKey: ["special-award-stats"],
    enabled: awards.length > 0,
    queryFn: async () => {
      const entries = await Promise.all(
        awards.map(async (a) => {
          const { data, error } = await supabase.rpc(
            "get_special_award_stats",
            {
              _award_id: a.id,
            },
          );
          if (error) {
            console.error("[admin] failed to load award stats", error);
            toast.error(`Couldn't load stats for ${a.title}.`, {
              id: `admin-special-stats-${a.id}`,
            });
          }
          const row = (data ?? [])[0] as
            { vote_count: number; voter_count: number } | undefined;
          return [a.id, row ?? { vote_count: 0, voter_count: 0 }] as const;
        }),
      );
      return Object.fromEntries(entries);
    },
  });

  async function createEdition() {
    const { error } = await supabase.rpc("admin_create_special_award_edition", {
      _year: 2027,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("PRC D'or 2027 special awards created");
    qc.invalidateQueries({ queryKey: ["special-awards"] });
    qc.invalidateQueries({ queryKey: ["periods"] });
  }

  if (awardsQ.isLoading) {
    return (
      <section className="glass-strong rounded-2xl p-6">
        <h2 className="mb-4 font-display text-2xl">Special Awards</h2>
        <div className="text-sm text-muted-foreground">Loading…</div>
      </section>
    );
  }

  if (awards.length === 0) {
    return (
      <section className="glass-strong rounded-2xl p-6">
        <h2 className="mb-1 flex items-center gap-2 font-display text-2xl">
          <Award className="h-5 w-5 text-gold" /> Special Awards — PRC D'or 2027
        </h2>
        <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
          Creates the PRC D'or 2027 voting period and the six special awards
          (Kopa Trophy, Yashin Trophy, Gerd Müller Trophy, Socrates Award, Best
          Midfielder Award, Best Defender Award) with their default eligibility
          rules. You can adjust eligibility on the four configurable awards,
          nominate players and open voting below once created. The two
          position-exclusive awards keep their fixed midfielder/defender rules.
          Existing voting periods and all historical data are untouched.
        </p>
        <Button
          onClick={createEdition}
          className="bg-gold-gradient text-background hover:opacity-90"
        >
          <Plus className="mr-1 h-4 w-4" /> Create PRC D'or 2027 special awards
        </Button>
      </section>
    );
  }

  return (
    <section className="glass-strong rounded-2xl p-6">
      <h2 className="mb-1 flex items-center gap-2 font-display text-2xl">
        <Award className="h-5 w-5 text-gold" /> Special Awards — PRC D'or 2027
      </h2>
      <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
        Configure eligibility, manage nominations, open voting and reveal
        results per award. Nominees: top-5 ballots score 5, 4, 3, 2, 1 points;
        the Yashin Trophy opens at 3 and ranks every nominee while it only has 3
        or 4. Best Midfielder and Best Defender are position-locked. Ordering is
        per edition.
      </p>

      {/* Master control: one atomic RPC for the six awards of the newest
          edition. The per-award cards below keep their individual switches. */}
      <div className="mb-4 rounded-xl border border-border bg-secondary/30 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-display text-lg">Master Control</div>
          <div className="text-xs text-muted-foreground">
            {scopeReady
              ? `Scope: PRC D'or ${latestEdition?.year ?? "—"} (${editionAwards.length} awards)`
              : "Scope: loading…"}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <Badge
            variant={
              votingStatus === "All Voting Open"
                ? "default"
                : votingStatus === "All Voting Closed"
                  ? "secondary"
                  : "outline"
            }
          >
            {votingStatus}
          </Badge>
          <Badge
            variant={
              resultsStatus === "All Results Visible"
                ? "default"
                : resultsStatus === "All Results Hidden"
                  ? "secondary"
                  : "outline"
            }
          >
            {resultsStatus}
          </Badge>
          {!scopeComplete && (
            <Badge variant="destructive">Incomplete edition</Badge>
          )}
        </div>

        <ul className="mt-3 divide-y divide-border/60 rounded-lg border border-border/60">
          {AWARD_KEYS.map((key) => {
            const award = editionAwards.find((a) => a.award_key === key);
            return (
              <li
                key={key}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
              >
                <span className="font-medium">
                  {award?.title ?? key.replace("_", " ")}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  {award ? (
                    <>
                      <Badge
                        variant={award.voting_open ? "default" : "secondary"}
                      >
                        {award.voting_open ? "Voting open" : "Voting closed"}
                      </Badge>
                      <Badge
                        variant={
                          award.results_visible ? "default" : "secondary"
                        }
                      >
                        {award.results_visible
                          ? "Results visible"
                          : "Results hidden"}
                      </Badge>
                    </>
                  ) : (
                    <Badge variant="destructive">missing</Badge>
                  )}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="mt-3 flex flex-wrap gap-2">
          {(Object.keys(MASTER_ACTIONS) as MasterAction[]).map((action) => {
            const cfg = MASTER_ACTIONS[action];
            const Icon =
              action === "open"
                ? Unlock
                : action === "close"
                  ? Lock
                  : action === "publish"
                    ? Eye
                    : EyeOff;
            return (
              <Button
                key={action}
                size="sm"
                variant={
                  action === "open" || action === "publish"
                    ? "default"
                    : "outline"
                }
                disabled={!scopeReady || !scopeComplete || masterBusy}
                onClick={() => setMasterConfirm(action)}
              >
                <Icon className="mr-1 h-4 w-4" /> {cfg.label}
              </Button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Each master action updates all six awards of this edition in a single
          atomic database operation — either all six change or none do.
        </p>
      </div>

      <AlertDialog
        open={masterConfirm !== null}
        onOpenChange={(open) => {
          if (!open && !masterBusy) setMasterConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {masterConfirm ? `${MASTER_ACTIONS[masterConfirm].label}?` : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {masterConfirm ? MASTER_ACTIONS[masterConfirm].confirm : ""} This
              applies to all six Special Awards of the current edition in one
              operation.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              variant="outline"
              disabled={masterBusy}
              onClick={() => setMasterConfirm(null)}
            >
              Cancel
            </Button>
            <Button
              disabled={masterBusy}
              className="bg-gold-gradient text-background hover:opacity-90"
              onClick={() => {
                if (masterConfirm) void runMaster(masterConfirm);
              }}
            >
              {masterBusy
                ? "Applying…"
                : masterConfirm
                  ? MASTER_ACTIONS[masterConfirm].label
                  : ""}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="space-y-4">
        {[...awards]
          .sort((a, b) => compareSpecialAwardKeys(a.award_key, b.award_key))
          .map((award) => (
            <AwardManageCard
              key={award.id}
              award={award}
              players={(playersQ.data ?? []) as SpecialPlayer[]}
              stats={
                (
                  statsQ.data as
                    | Record<
                        string,
                        { vote_count: number; voter_count: number }
                      >
                    | undefined
                )?.[award.id] ?? { vote_count: 0, voter_count: 0 }
              }
            />
          ))}
      </div>
    </section>
  );
}

function AwardManageCard({
  award,
  players,
  stats,
}: {
  award: SpecialAward;
  players: SpecialPlayer[];
  stats: { vote_count: number; voter_count: number };
}) {
  const qc = useQueryClient();

  const candidatesQ = useQuery({
    queryKey: ["special-award-candidates", award.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("special_award_candidates")
        .select(
          "id, award_id, player_id, player:player_id(id, full_name, position, jersey_number, profile_image)",
        )
        .eq("award_id", award.id);
      if (error) {
        console.error("[admin] failed to load nominations", error);
        toast.error(`Couldn't load nominees for ${award.title}.`, {
          id: `admin-special-candidates-${award.id}`,
        });
      }
      return data ?? [];
    },
  });

  const candidates = (candidatesQ.data ?? []) as unknown as SpecialCandidate[];
  const nominatedIds = new Set(candidates.map((c) => c.player_id));

  const [eligType, setEligType] = useState<SpecialAward["eligibility_type"]>(
    award.eligibility_type,
  );
  const [maxAge, setMaxAge] = useState<number | "">(
    award.eligibility_max_age ?? "",
  );
  const [eligPosition, setEligPosition] = useState<string>(
    award.eligibility_position ?? "",
  );
  const [pick, setPick] = useState<string>("");
  const [resetOpen, setResetOpen] = useState(false);

  function refresh() {
    qc.invalidateQueries({ queryKey: ["special-award-candidates", award.id] });
    qc.invalidateQueries({ queryKey: ["special-awards"] });
    qc.invalidateQueries({ queryKey: ["special-award-stats"] });
  }

  function eligiblePlayers(): SpecialPlayer[] {
    return players.filter((p) => {
      if (nominatedIds.has(p.id)) return false;
      if (eligType === "by_position_group")
        // Preview only: admin_nominate_player re-checks the normalised
        // position group server-side on every nomination.
        return positionGroup(p.position) === award.eligibility_position_group;
      if (eligType === "by_position") return p.position === eligPosition;
      if (eligType === "max_age")
        return p.age != null && p.age <= Number(maxAge);
      return true;
    });
  }

  async function saveEligibility() {
    // Always send all four named args. JSON.stringify drops `undefined`
    // keys, and PostgREST then cannot resolve the 4-parameter RPC
    // (PGRST202 schema-cache miss). SQL NULL is the correct "unset" value.
    const { error } = await supabase.rpc(
      "admin_set_special_award_eligibility",
      {
        _award_id: award.id,
        _eligibility_type: eligType,
        _max_age: eligType === "max_age" ? Number(maxAge) : null,
        _position:
          eligType === "by_position" && eligPosition
            ? (eligPosition as Database["public"]["Enums"]["player_position"])
            : null,
      },
    );
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Eligibility updated for ${award.title}`);
    refresh();
  }

  async function nominate() {
    if (!pick) return;
    const { error } = await supabase.rpc("admin_nominate_player", {
      _award_id: award.id,
      _player_id: pick,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    setPick("");
    refresh();
  }

  async function removeNominee(playerId: string) {
    const { error } = await supabase.rpc("admin_remove_nominee", {
      _award_id: award.id,
      _player_id: playerId,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    refresh();
  }

  async function setStatus(votingOpen: boolean, resultsVisible: boolean) {
    const { error } = await supabase.rpc("admin_set_special_award_status", {
      _award_id: award.id,
      _voting_open: votingOpen,
      _results_visible: resultsVisible,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`${award.title} updated`);
    refresh();
  }

  async function resetVotes() {
    const { error } = await supabase.rpc("admin_reset_special_votes", {
      _award_id: award.id,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Votes reset for ${award.title}`);
    refresh();
  }

  const pool = eligiblePlayers();

  return (
    <div className="rounded-xl border border-border p-4">
      {/* Header: title + stats + status toggles */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 font-display text-lg">
            {isPositionGroupAward(award.award_key) && (
              <Medal className="h-5 w-5 shrink-0 text-gold" />
            )}
            {award.title}
          </div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {award.description ?? describeEligibility(award)} ·{" "}
            {candidates.length}/
            {"yashin" === award.award_key ||
            "best_midfielder" === award.award_key
              ? "3+"
              : "5+"}{" "}
            nominees · {stats.voter_count} ballots · {stats.vote_count} ranked
            picks
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-sm">
          <div className="flex items-center gap-2">
            Voting
            <Switch
              checked={award.voting_open}
              onCheckedChange={(v) => setStatus(v, award.results_visible)}
            />
          </div>
          <div className="flex items-center gap-2">
            Live Results
            <Switch
              checked={award.results_visible}
              onCheckedChange={(v) => setStatus(award.voting_open, v)}
            />
          </div>
          <ResetButton
            onConfirm={resetVotes}
            disabled={stats.vote_count === 0}
          />
        </div>
      </div>

      {/* Eligibility configuration. The two position-exclusive awards display
          their fixed rule instead of the editor: the server rejects any
          eligibility change for them (admin_set_special_award_eligibility). */}
      <div className="mt-4 flex flex-wrap items-end gap-3 rounded-lg bg-secondary/30 p-3">
        {award.eligibility_type === "by_position_group" ? (
          <div className="w-64">
            <Label>Eligibility rule</Label>
            <div className="mt-1 rounded-md border border-border bg-secondary/40 px-3 py-2 text-sm">
              Position-locked:{" "}
              {positionGroupPlural(award.eligibility_position_group)} only
            </div>
          </div>
        ) : (
          <>
            <div className="w-44">
              <Label>Eligibility rule</Label>
              <Select
                value={eligType}
                onValueChange={(v) =>
                  setEligType(v as SpecialAward["eligibility_type"])
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All players</SelectItem>
                  <SelectItem value="by_position">By position</SelectItem>
                  <SelectItem value="max_age">Max age</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {eligType === "max_age" && (
              <div className="w-32">
                <Label>Max age</Label>
                <Input
                  type="number"
                  min={1}
                  value={maxAge}
                  onChange={(e) =>
                    setMaxAge(e.target.value ? Number(e.target.value) : "")
                  }
                />
              </div>
            )}
            {eligType === "by_position" && (
              <div className="w-44">
                <Label>Position</Label>
                <Select value={eligPosition} onValueChange={setEligPosition}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select position" />
                  </SelectTrigger>
                  <SelectContent>
                    {[
                      "Goalkeeper",
                      "Defender",
                      "Midfielder",
                      "Winger",
                      "Striker",
                    ].map((p) => (
                      <SelectItem key={p} value={p}>
                        {p}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={saveEligibility}
              disabled={stats.vote_count > 0}
            >
              Save rule
            </Button>
            {stats.vote_count > 0 && (
              <span className="text-xs text-muted-foreground">
                Eligibility locked while ballots exist.
              </span>
            )}
          </>
        )}
      </div>

      {/* Nominations */}
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="min-w-[260px] flex-1">
          <Label>Nominate player ({pool.length} eligible)</Label>
          <Select value={pick} onValueChange={setPick}>
            <SelectTrigger>
              <SelectValue placeholder="Select a player" />
            </SelectTrigger>
            <SelectContent>
              {pool.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.full_name}
                  {p.jersey_number ? ` (#${p.jersey_number})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          size="sm"
          onClick={nominate}
          disabled={!pick || award.voting_open}
          className="bg-gold-gradient text-background hover:opacity-90"
        >
          <Plus className="mr-1 h-4 w-4" /> Nominate
        </Button>
        {award.voting_open && (
          <span className="text-xs text-muted-foreground">
            Voting is open: nominations are locked.
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {candidates.length === 0 && (
          <div className="text-sm text-muted-foreground">No nominees yet.</div>
        )}
        {candidates.map((c) => (
          <span
            key={c.id}
            className="flex items-center gap-2 rounded-full border border-border bg-secondary/40 py-1 pl-1 pr-2 text-sm"
          >
            <PlayerAvatar
              path={c.player.profile_image}
              name={c.player.full_name ?? ""}
              className="h-7 w-7"
            />
            <span className="pr-1">{c.player.full_name}</span>
            <button
              className="rounded-full p-0.5 text-muted-foreground hover:text-destructive"
              onClick={() => removeNominee(c.player_id)}
              disabled={stats.vote_count > 0}
              title={
                stats.vote_count > 0
                  ? "Reset votes first to remove a nominee"
                  : "Remove nominee"
              }
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

function describeEligibility(award: SpecialAward): string {
  switch (award.eligibility_type) {
    case "by_position":
      return `Eligible: ${award.eligibility_position}s only`;
    case "by_position_group":
      return `Eligible: ${positionGroupPlural(award.eligibility_position_group)} only`;
    case "max_age":
      return `Eligible: age ≤ ${award.eligibility_max_age}`;
    default:
      return "Eligible: all players";
  }
}
