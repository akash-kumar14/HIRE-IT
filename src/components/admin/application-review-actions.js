"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  BUTTON_CLASS,
  FormError,
  INPUT_CLASS,
  LABEL_CLASS,
} from "@/components/auth/form-ui.js";
import { postJson } from "@/lib/ui/auth-forms.js";
import {
  MAX_REVIEW_TEXT_LENGTH,
  buildApprovePayload,
  buildRejectPayload,
} from "@/lib/ui/admin-application-form.js";

const SECONDARY_BUTTON_CLASS =
  "inline-flex w-full justify-center rounded-md border border-border px-4 py-2 text-sm font-semibold text-ink disabled:opacity-60";
const REJECT_BUTTON_CLASS =
  "inline-flex w-full justify-center rounded-md border border-danger px-4 py-2 text-sm font-semibold text-danger disabled:opacity-60";

export function ApplicationReviewActions({ application }) {
  const router = useRouter();
  const [mode, setMode] = useState(null);
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  if (application.status !== "pending") {
    return (
      <p className="text-sm text-ink-muted">
        This application is already {application.status}.
      </p>
    );
  }

  function cancel() {
    setMode(null);
    setError("");
  }

  async function submit(decision) {
    setError("");
    setPending(true);

    try {
      const endpoint = `/api/v1/admin/provider-applications/${application.id}`;

      if (decision === "approve") {
        await postJson(`${endpoint}/approve`, buildApprovePayload({ note }));
      } else {
        await postJson(`${endpoint}/reject`, buildRejectPayload({ reason }));
      }

      router.refresh();
      router.push("/admin");
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-4">
      <FormError message={error} />

      {mode === null ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setMode("approve")}
            className={BUTTON_CLASS}
          >
            Approve application
          </button>
          <button
            type="button"
            onClick={() => setMode("reject")}
            className={REJECT_BUTTON_CLASS}
          >
            Reject application
          </button>
        </div>
      ) : null}

      {mode === "approve" ? (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            submit("approve");
          }}
        >
          <div>
            <label htmlFor="approve-note" className={LABEL_CLASS}>
              Approval note (optional)
            </label>
            <textarea
              id="approve-note"
              rows={3}
              maxLength={MAX_REVIEW_TEXT_LENGTH}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="submit" disabled={pending} className={BUTTON_CLASS}>
              {pending ? "Approving..." : "Confirm approval"}
            </button>
            <button
              type="button"
              onClick={cancel}
              disabled={pending}
              className={SECONDARY_BUTTON_CLASS}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {mode === "reject" ? (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            submit("reject");
          }}
        >
          <div>
            <label htmlFor="reject-reason" className={LABEL_CLASS}>
              Rejection reason
            </label>
            <textarea
              id="reject-reason"
              rows={3}
              required
              maxLength={MAX_REVIEW_TEXT_LENGTH}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="submit" disabled={pending} className={REJECT_BUTTON_CLASS}>
              {pending ? "Rejecting..." : "Confirm rejection"}
            </button>
            <button
              type="button"
              onClick={cancel}
              disabled={pending}
              className={SECONDARY_BUTTON_CLASS}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
