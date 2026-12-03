import Link from "next/link";
import { notFound } from "next/navigation";
import { ApplicationReviewActions } from "@/components/admin/application-review-actions.js";
import { getApplication } from "@/modules/providers/application-review.service.js";
import { ProviderProfileNotFoundError } from "@/modules/providers/provider-applications.service.js";
import { validateUuidParam } from "@/modules/providers/application-review.validation.js";

export const dynamic = "force-dynamic";

const DATE_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

const CARD_CLASS = "rounded-lg border border-border bg-surface p-6 shadow-sm";

function formatDate(value) {
  if (!value) return "—";

  const date = value instanceof Date ? value : new Date(value);

  return Number.isNaN(date.getTime()) ? "—" : DATE_FORMATTER.format(date);
}

function formatLabel(value) {
  if (!value) return "—";

  return String(value)
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

async function loadApplication(id) {
  try {
    return await getApplication(validateUuidParam(id));
  } catch (error) {
    if (
      error instanceof ProviderProfileNotFoundError ||
      error?.name === "ValidationError"
    ) {
      notFound();
    }

    throw error;
  }
}

function DetailRow({ label, children }) {
  return (
    <div className="grid gap-1">
      <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
        {label}
      </dt>
      <dd className="text-sm text-ink">{children}</dd>
    </div>
  );
}

export default async function AdminApplicationDetailPage({ params }) {
  const { id } = await params;
  const application = await loadApplication(id);

  return (
    <section className="grid gap-8">
      <header className="grid gap-2">
        <p className="text-sm font-medium text-brand">Admin workspace</p>
        <h1 className="text-3xl font-semibold sm:text-4xl">Provider application</h1>
        <p className="text-ink-muted">
          {application.displayName ?? application.applicant.fullName} ·{" "}
          {formatLabel(application.status)} · submitted {formatDate(application.submittedAt)}
        </p>
        <Link href="/admin" className="mt-2 font-medium text-brand">
          Back to overview
        </Link>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={CARD_CLASS}>
          <h2 className="text-xl font-semibold">Applicant</h2>
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            <DetailRow label="Full name">{application.applicant.fullName}</DetailRow>
            <DetailRow label="Email">{application.applicant.email}</DetailRow>
            <DetailRow label="Phone">{application.applicant.phone ?? "—"}</DetailRow>
            <DetailRow label="Email verified">
              {application.applicant.emailVerifiedAt
                ? formatDate(application.applicant.emailVerifiedAt)
                : "Not verified"}
            </DetailRow>
            <DetailRow label="Account status">
              {formatLabel(application.applicant.status)}
            </DetailRow>
          </dl>
        </section>

        <section className={CARD_CLASS}>
          <h2 className="text-xl font-semibold">Profile</h2>
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            <DetailRow label="Display name">
              {application.displayName ?? "—"}
            </DetailRow>
            <DetailRow label="Status">{formatLabel(application.status)}</DetailRow>
            <DetailRow label="Submitted">{formatDate(application.submittedAt)}</DetailRow>
            <DetailRow label="Approved">{formatDate(application.approvedAt)}</DetailRow>
            <DetailRow label="Available for work">
              {application.isAvailable ? "Yes" : "No"}
            </DetailRow>
          </dl>
          <dl className="mt-4 grid gap-1">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
              Bio
            </dt>
            <dd className="whitespace-pre-line text-sm text-ink">
              {application.bio ?? "—"}
            </dd>
          </dl>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={CARD_CLASS}>
          <h2 className="text-xl font-semibold">Skills</h2>
          {application.skills.length === 0 ? (
            <p className="mt-4 text-sm text-ink-muted">No skills listed.</p>
          ) : (
            <ul className="mt-4 grid gap-2 text-sm">
              {application.skills.map((skill) => (
                <li
                  key={skill.id}
                  className="flex items-center justify-between border-b border-border pb-2 last:border-b-0"
                >
                  <span className="font-medium">
                    {skill.name}
                    {skill.isPrimary ? (
                      <span className="ml-2 text-xs font-normal text-brand">
                        Primary
                      </span>
                    ) : null}
                  </span>
                  <span className="text-ink-muted">
                    {skill.yearsOfExperience != null
                      ? `${skill.yearsOfExperience} yrs`
                      : "—"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={CARD_CLASS}>
          <h2 className="text-xl font-semibold">Verification records</h2>
          {application.verifications.length === 0 ? (
            <p className="mt-4 text-sm text-ink-muted">No verification records.</p>
          ) : (
            <ul className="mt-4 grid gap-3 text-sm">
              {application.verifications.map((verification) => (
                <li key={verification.id} className="border-b border-border pb-2 last:border-b-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{verification.requirementName}</span>
                    <span className="text-ink-muted">
                      {formatLabel(verification.status)}
                    </span>
                  </div>
                  <p className="text-ink-muted">
                    {verification.documentType ?? "Document"} ·{" "}
                    {verification.hasDocument ? "Uploaded" : "Not uploaded"}
                  </p>
                  {verification.expiresAt ? (
                    <p className="text-ink-muted">
                      Expires {formatDate(verification.expiresAt)}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-ink-muted">
            Document contents are private and cannot be opened from this page yet.
          </p>
        </section>
      </div>

      <section className={CARD_CLASS}>
        <h2 className="text-xl font-semibold">Decision</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Approve or reject this pending application. The decision is audited.
        </p>
        <div className="mt-4">
          <ApplicationReviewActions application={application} />
        </div>
      </section>
    </section>
  );
}
