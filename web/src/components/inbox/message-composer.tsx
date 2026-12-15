"use client";

import { useActionState, useRef, useState } from "react";
import { assignConversationAction, sendInboxMessageAction } from "@/app/comm-actions";
import { SubmitButton } from "@/components/submit-button";

type Props = {
  conversationId: string;
  /** assignmentVersion at render time; the server rejects the send if ownership changed meanwhile. */
  version: number;
  /** "whatsapp" or "email" only when that channel is connected and configured; otherwise everything records locally. */
  transport: "whatsapp" | "email" | "local";
  /** Write grant and assigned to the signed-in employee. */
  canSend: boolean;
  /** Write grant and the local recorded channel: drafts may be saved without owning the conversation. */
  canDraft: boolean;
  /** Plain-language explanation shown when sending is unavailable. */
  blockedReason: string;
  /** Honest description of what Send does on this channel. */
  deliveryNote: string;
  /** Employee id to claim as, when the conversation is unassigned and the user can claim. */
  claimAs: string | null;
  returnPath: string;
};

type Feedback = { kind: "idle" | "ok" | "error"; message: string };

export function MessageComposer({ conversationId, version, transport, canSend, canDraft, blockedReason, deliveryNote, claimAs, returnPath }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [baseKey] = useState(() => crypto.randomUUID());
  const [sent, setSent] = useState(0);
  const [body, setBody] = useState("");
  const [wantInternal, setWantInternal] = useState(false);
  const [wantDraft, setWantDraft] = useState(false);

  const internal = wantInternal && canSend;
  const draft = canDraft && !internal && (wantDraft || !canSend);
  const writable = canSend || draft;
  const canSubmit = body.trim().length > 0 && writable;

  const [feedback, formAction, pending] = useActionState(async (_previous: Feedback, formData: FormData): Promise<Feedback> => {
    const result = await sendInboxMessageAction(formData);
    if (!result.ok) return { kind: "error", message: result.error };
    setBody("");
    setSent((count) => count + 1);
    formRef.current?.setAttribute("data-dirty", "false");
    textRef.current?.focus();
    return { kind: "ok", message: result.notice };
  }, { kind: "idle", message: "" } as Feedback);

  const label = internal ? "Add note" : draft ? "Save draft" : transport === "whatsapp" ? "Send on WhatsApp" : transport === "email" ? "Send by email" : "Record reply";
  const pendingLabel = internal ? "Saving" : draft ? "Saving" : transport !== "local" ? "Sending" : "Recording";

  return (
    <div className="chat-composer" data-mode={internal ? "internal" : draft ? "draft" : "reply"}>
      {claimAs ? (
        <form action={assignConversationAction} className="chat-claim">
          <input type="hidden" name="id" value={conversationId} />
          <input type="hidden" name="version" value={version} />
          <input type="hidden" name="employeeId" value={claimAs} />
          <input type="hidden" name="return" value={returnPath} />
          <span>Nobody owns this conversation yet.</span>
          <SubmitButton label="Claim conversation" pendingLabel="Claiming" className="inbox-btn inbox-btn-primary" />
        </form>
      ) : null}

      {!canSend ? <p className="chat-blocked" role="status">{blockedReason}{canDraft ? " You can still save a local draft." : ""}</p> : null}

      <form ref={formRef} action={formAction}>
        <input type="hidden" name="conversationId" value={conversationId} />
        <input type="hidden" name="version" value={version} />
        <input type="hidden" name="transport" value={transport} />
        <input type="hidden" name="idempotencyKey" value={`${baseKey}-${sent}`} suppressHydrationWarning />
        <input type="hidden" name="internal" value={internal ? "yes" : "no"} />
        <input type="hidden" name="draft" value={draft ? "yes" : "no"} />
        <label className="sr-only" htmlFor={`composer-${conversationId}`}>{internal ? "Internal note" : "Reply"}</label>
        <textarea
          id={`composer-${conversationId}`}
          ref={textRef}
          name="body"
          value={body}
          rows={3}
          maxLength={4096}
          disabled={!writable}
          placeholder={!writable ? "Sending is unavailable for you on this conversation." : internal ? "Write an internal note. The customer will not see it." : "Write a reply. Enter to send, Shift+Enter for a new line."}
          onChange={(event) => {
            setBody(event.target.value);
            // LiveRefresh skips router.refresh() while a form is dirty, so a typed draft is never disturbed.
            formRef.current?.setAttribute("data-dirty", event.target.value.trim() ? "true" : "false");
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (canSubmit && !pending) formRef.current?.requestSubmit();
          }}
        />
        <div className="chat-composer-bar">
          <div className="chat-toggles">
            <label>
              <input type="checkbox" checked={internal} disabled={!canSend} onChange={(event) => setWantInternal(event.target.checked)} />
              Internal note
            </label>
            {canDraft ? (
              <label>
                <input type="checkbox" checked={draft} disabled={internal || !canSend} onChange={(event) => setWantDraft(event.target.checked)} />
                Save as draft
              </label>
            ) : null}
          </div>
          <SubmitButton label={label} pendingLabel={pendingLabel} disabled={!canSubmit} className="inbox-btn inbox-btn-primary" />
        </div>
        <p className="chat-hint">{internal ? "Internal notes are visible to staff only and are never delivered." : draft ? "Drafts stay in PLU and are not sent." : deliveryNote}</p>
        {feedback.kind === "error" ? <p className="chat-feedback chat-feedback-error" role="alert">{feedback.message}</p> : null}
        {feedback.kind === "ok" ? <p className="chat-feedback" role="status">{feedback.message}</p> : null}
      </form>
    </div>
  );
}
