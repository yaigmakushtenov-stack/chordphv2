import "server-only";

export type ChartReviewEmailResult = "sent" | "unconfigured" | "failed";

export async function sendChartRejectionEmail(input: {
  reviewId: string;
  ownerEmail: string;
  title: string;
  note: string;
  trackId: string;
}): Promise<ChartReviewEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.CHORD_REVIEW_FROM_EMAIL?.trim();
  if (!apiKey || !from) return "unconfigured";

  const base = process.env.CHORD_REVIEW_APP_URL || process.env.BETTER_AUTH_URL;
  const origin = base && URL.canParse(base) ? new URL(base) : null;
  const chartPath = `/track/${encodeURIComponent(input.trackId)}`;
  const chartUrl = origin?.protocol === "https:" ? new URL(chartPath, origin.origin).href : null;
  const title = input.title.replace(/[\r\n]/g, " ");
  const text = [
    `Your ChordPH submission "${title}" was returned for changes.`,
    input.note,
    "Open your chart in Personal chord charts, make the corrections, then submit it for review again.",
    ...(chartUrl ? [chartUrl] : []),
  ].join("\n\n");

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `chord-review/${input.reviewId}`,
      },
      body: JSON.stringify({ from, to: [input.ownerEmail], subject: "ChordPH chart returned for changes", text }),
      signal: AbortSignal.timeout(8_000),
    });
    return response.ok ? "sent" : "failed";
  } catch (error) {
    if (error instanceof TypeError || (error instanceof Error && error.name === "TimeoutError")) return "failed";
    throw error;
  }
}


export async function sendChartWorkflowEmail(input: {
  kind: "submitted" | "approved";
  noticeId: string;
  recipientId: string;
  recipientEmail: string;
  title: string;
  trackId: string;
}): Promise<ChartReviewEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.CHORD_REVIEW_FROM_EMAIL?.trim();
  if (!apiKey || !from) return "unconfigured";

  const base = process.env.CHORD_REVIEW_APP_URL || process.env.BETTER_AUTH_URL;
  const origin = base && URL.canParse(base) ? new URL(base) : null;
  const path = input.kind === "submitted"
    ? `/admin/chart-approvals?track=${encodeURIComponent(input.trackId)}`
    : "/annotation/submissions?queue=approved";
  const url = origin?.protocol === "https:" ? new URL(path, origin.origin).href : null;
  const title = input.title.replace(/[\r\n]/g, " ");
  const subject = input.kind === "submitted" ? "ChordPH chart awaiting review" : "ChordPH chart approved";
  const message = input.kind === "submitted"
    ? `A new chord chart, "${title}", is awaiting approval. Sign in to review it.`
    : `Your submission "${title}" has been approved and is now public. Sign in to read your approval notice.`;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `chord-${input.kind}/${input.noticeId}/${input.recipientId}`,
      },
      body: JSON.stringify({ from, to: [input.recipientEmail], subject, text: [message, ...(url ? [url] : [])].join("\n\n") }),
      signal: AbortSignal.timeout(8_000),
    });
    return response.ok ? "sent" : "failed";
  } catch (error) {
    if (error instanceof TypeError || (error instanceof Error && error.name === "TimeoutError")) return "failed";
    throw error;
  }
}
