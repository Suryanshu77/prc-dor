import { useRef, useState } from "react";
import { Megaphone, Send, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { toast } from "sonner";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

const MAX_MESSAGE_LENGTH = 2000;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

export default function BroadcastSection() {
  const [message, setMessage] = useState("");
  const [imageData, setImageData] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const broadcastIdRef = useRef<string | null>(null);

  function clearImage() {
    setImageData(null);
    setImageName(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function handlePick(event: React.ChangeEvent<HTMLInputElement>) {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    if (files.length > 1) {
      toast.error("Choose only one image.");
      clearImage();
      return;
    }

    const file = files[0];

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      toast.error("Only PNG, JPEG or WebP images are allowed.");
      clearImage();
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      toast.error("The image must be 2 MB or smaller.");
      clearImage();
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      setImageData(dataUrl);
      setImageName(file.name);
    } catch {
      toast.error("Couldn't read that image.");
      clearImage();
    }
  }

  async function sendBroadcast() {
    const text = message.trim();
    if (!text) {
      toast.error("Write a message first.");
      return;
    }
    if (text.length > MAX_MESSAGE_LENGTH) {
      toast.error(
        `The message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
      );
      return;
    }

    const broadcastId = broadcastIdRef.current ?? crypto.randomUUID();
    broadcastIdRef.current = broadcastId;

    setBusy(true);
    try {
      const { data, error } = await db.rpc("admin_send_broadcast", {
        p_broadcast_id: broadcastId,
        p_message: text,
        p_image_data: imageData,
      });

      if (error) throw error;

      const count = typeof data === "number" ? data : 0;
      toast.success(
        count > 0
          ? `Sent to ${count} ${count === 1 ? "person" : "people"}.`
          : "This broadcast was already sent.",
      );

      broadcastIdRef.current = null;
      setMessage("");
      clearImage();
      setConfirmOpen(false);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Couldn't send the broadcast.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="send-to-everyone" className="glass-strong rounded-2xl p-6">
      <h2 className="mb-1 flex items-center gap-2 font-display text-2xl">
        <Megaphone className="h-5 w-5 text-gold" /> Send to Everyone
      </h2>
      <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
        Send one announcement to every approved player. Only the authenticated
        admin can use this, and you will not receive your own broadcast.
      </p>

      <div className="space-y-4">
        <div>
          <Label htmlFor="broadcast-message">Message</Label>
          <Textarea
            id="broadcast-message"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Write your announcement..."
            rows={5}
            maxLength={MAX_MESSAGE_LENGTH}
            disabled={busy}
          />
          <div className="mt-1 text-right text-xs text-muted-foreground">
            {message.length}/{MAX_MESSAGE_LENGTH}
          </div>
        </div>

        <div>
          <Label htmlFor="broadcast-image">Image (optional)</Label>
          <input
            id="broadcast-image"
            ref={fileRef}
            type="file"
            accept={ALLOWED_IMAGE_TYPES.join(",")}
            onChange={handlePick}
            disabled={busy}
            className="block w-full cursor-pointer text-sm text-muted-foreground file:mr-3 file:cursor-pointer file:rounded-md file:border file:border-gold/30 file:bg-gold/10 file:px-3 file:py-2 file:text-sm file:font-medium file:text-gold hover:file:bg-gold/20"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            One PNG, JPEG or WebP image, up to 2 MB.
          </p>

          {imageData && (
            <div className="mt-3 flex items-start gap-3">
              <img
                src={imageData}
                alt={imageName ?? "Selected image"}
                className="max-h-48 rounded-lg border border-border object-contain"
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearImage}
                disabled={busy}
              >
                <X className="mr-1 h-4 w-4" /> Remove
              </Button>
            </div>
          )}
        </div>

        <Button
          type="button"
          onClick={() => setConfirmOpen(true)}
          disabled={busy || message.trim().length === 0}
          className="bg-gold-gradient text-background hover:opacity-90"
        >
          <Send className="mr-1 h-4 w-4" /> Send to Everyone
        </Button>
      </div>

      <AlertDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirmOpen(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send this to everyone?</AlertDialogTitle>
            <AlertDialogDescription>
              This will deliver your message
              {imageData ? " and image" : ""} to every approved player. You will
              not receive it yourself.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              className="bg-gold-gradient text-background hover:opacity-90"
              onClick={(event) => {
                event.preventDefault();
                void sendBroadcast();
              }}
            >
              {busy ? "Sending..." : "Send to Everyone"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
