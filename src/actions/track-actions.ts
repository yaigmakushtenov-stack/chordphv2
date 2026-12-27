"use server";

import "server-only";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { actionFailure, actionSuccess, type ActionResult } from "@/lib/actions";
import { auth } from "@/lib/auth";
import {
  TrackAnnotationServiceError,
  TrackAudioServiceError,
  TrackDeletionServiceError,
  TrackService,
} from "@/services/track-service";
import type {
  AttachTrackAudioActionInput,
  CreatedTrackAnnotationData,
  CreateTrackAnnotationActionInput,
  SavedTrackData,
  SaveTrackAnnotationActionInput,
  SaveTrackDetailsActionInput,
} from "@/types/track";

type TrackActionData = {
  trackId: string;
};

export async function deleteChordChart(trackId: string): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return actionFailure("UNAUTHENTICATED", "Sign in to delete a chord chart.");
  if (!isTrackId(trackId) || trackId.trim().length > 255) {
    return actionFailure("VALIDATION_ERROR", "The chord chart is invalid.");
  }
  try {
    await TrackService.deleteTrackAsSuperAdmin(userId, trackId.trim());
  } catch (error: unknown) {
    if (!(error instanceof TrackDeletionServiceError)) throw error;
    switch (error.code) {
      case "FORBIDDEN":
        return actionFailure("FORBIDDEN", "Only the verified super-admin account can delete chord charts.");
      case "NOT_FOUND":
        return actionFailure("NOT_FOUND", "Chord chart not found.");
      case "IN_USE":
        return actionFailure("CONFLICT", "This chart is used in a setlist or custom arrangement. Remove those references before deleting it.");
      case "CONFLICT":
        return actionFailure("CONFLICT", "The chart changed while deleting. Refresh the page and try again.");
    }
  }
  revalidatePath(`/track/${trackId.trim()}`, "layout");
  revalidatePath("/annotation");
  revalidatePath("/browse");
  revalidatePath("/");
  return actionSuccess(null);
}

export async function attachAudio(
  input: AttachTrackAudioActionInput,
): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to attach audio.");
  }
  if (
    !isRecord(input) ||
    !isTrackId(input.trackId) ||
    input.trackId.trim().length > 255 ||
    !isTrackId(input.musicFileId) ||
    input.musicFileId.trim().length > 255
  ) {
    return actionFailure("VALIDATION_ERROR", "The audio attachment is invalid.");
  }

  let track: Awaited<ReturnType<typeof TrackService.attachTrackAudio>>;
  try {
    track = await TrackService.attachTrackAudio({
      ownerId: userId,
      trackId: input.trackId.trim(),
      musicFileId: input.musicFileId.trim(),
    });
  } catch (error: unknown) {
    if (!(error instanceof TrackAudioServiceError)) throw error;
    switch (error.code) {
      case "NOT_FOUND":
        return actionFailure("NOT_FOUND", "Track not found.");
      case "ALREADY_ATTACHED":
        return actionFailure(
          "CONFLICT",
          "This track already has audio. Refresh the page.",
        );
      case "AUDIO_UNAVAILABLE":
        return actionFailure(
          "VALIDATION_ERROR",
          "This audio is unavailable or already attached to another track. Upload a separate copy.",
        );
      case "CONFLICT":
        return actionFailure(
          "CONFLICT",
          "Audio changed while attaching. Refresh the page or retry.",
        );
    }
  }

  revalidateCustomArrangement(track.copyForEntry);
  revalidatePath(`/track/${input.trackId.trim()}`);
  revalidatePath(`/track/${input.trackId.trim()}/annotate`);
  revalidatePath("/annotation");
  return actionSuccess(null);
}

export async function createNew(
  input: CreateTrackAnnotationActionInput,
): Promise<ActionResult<CreatedTrackAnnotationData>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to create an annotation.");
  }

  if (!isCreateInput(input)) {
    return actionFailure(
      "VALIDATION_ERROR",
      "The annotation details are invalid.",
    );
  }

  try {
    const track = await TrackService.createTrackWithAnnotation({
      ...input,
      ownerId: userId,
      key: emptyToNull(input.key),
      timeSignature: emptyToNull(input.timeSignature),
      tuning: emptyToNull(input.tuning),
      youtubeLink: emptyToNull(input.youtubeLink),
      spotifyLink: emptyToNull(input.spotifyLink),
    });

    return actionSuccess({ trackId: track.id });
  } catch (error: unknown) {
    if (!(error instanceof TrackAnnotationServiceError)) {
      throw error;
    }

    return actionFailure("VALIDATION_ERROR", error.message);
  }
}

export async function saveDetails(
  input: SaveTrackDetailsActionInput,
): Promise<ActionResult<SavedTrackData>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to update this track.");
  }

  if (!isTrackDetailsInput(input)) {
    return actionFailure("VALIDATION_ERROR", "The track details are invalid.");
  }

  try {
    const track = await TrackService.saveTrackDetails({
      ...input,
      ownerId: userId,
      key: emptyToNull(input.key),
      timeSignature: emptyToNull(input.timeSignature),
      tuning: emptyToNull(input.tuning),
      youtubeLink: emptyToNull(input.youtubeLink),
      spotifyLink: emptyToNull(input.spotifyLink),
    });

    revalidateCustomArrangement(track.copyForEntry);
    if (track.submissionId) await notifyReviewers(userId, track.id, track.submissionId);
    return actionSuccess({ updatedAt: track.updatedAt.toISOString() });
  } catch (error: unknown) {
    return handleTrackServiceError(error, "Track not found.");
  }
}

export async function saveAnnotation(
  input: SaveTrackAnnotationActionInput,
): Promise<ActionResult<SavedTrackData>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to annotate this track.");
  }

  if (!isTrackAnnotationInput(input)) {
    return actionFailure("VALIDATION_ERROR", "The annotation is invalid.");
  }

  try {
    const track = await TrackService.saveTrackAnnotation({
      ...input,
      ownerId: userId,
    });

    revalidateCustomArrangement(track.copyForEntry);
    if (track.submissionId) await notifyReviewers(userId, track.id, track.submissionId);
    return actionSuccess({
      updatedAt:
        track.annotation?.updatedAt.toISOString() ?? new Date().toISOString(),
    });
  } catch (error: unknown) {
    return handleTrackServiceError(error, "Track not found.");
  }
}

export async function saveAdminChartDetails(input: SaveTrackDetailsActionInput, revision: string): Promise<ActionResult<SavedTrackData>> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return actionFailure("UNAUTHENTICATED", "Sign in to edit this chart.");
  const trackUpdatedAt = parseReviewRevision(revision);
  if (!isTrackDetailsInput(input) || !trackUpdatedAt) return actionFailure("VALIDATION_ERROR", "Reload the chart before editing.");
  try {
    const track = await TrackService.saveAdminSubmittedTrackDetails({
      ...input, ownerId: userId, trackUpdatedAt,
      key: emptyToNull(input.key), timeSignature: emptyToNull(input.timeSignature),
      tuning: emptyToNull(input.tuning), youtubeLink: emptyToNull(input.youtubeLink), spotifyLink: emptyToNull(input.spotifyLink),
    });
    revalidateAdminChart(input.trackId);
    return actionSuccess({ updatedAt: track.updatedAt.toISOString() });
  } catch (error) {
    return handleTrackServiceError(error, "Chart not found.");
  }
}

export async function saveAdminChartAnnotation(trackId: string, trackRevision: string, annotationRevision: string, lyricsAndChords: string): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return actionFailure("UNAUTHENTICATED", "Sign in to edit this chart.");
  const trackUpdatedAt = parseReviewRevision(trackRevision);
  const annotationUpdatedAt = parseReviewRevision(annotationRevision);
  if (!isTrackId(trackId) || trackId.length > 255 || !trackUpdatedAt || !annotationUpdatedAt ||
    typeof lyricsAndChords !== "string" || !lyricsAndChords.trim() || lyricsAndChords.length > 100_000) {
    return actionFailure("VALIDATION_ERROR", "Enter valid chart text and reload if the chart changed.");
  }
  try {
    await TrackService.saveAdminSubmittedTrackAnnotation({ userId, trackId, trackUpdatedAt, annotationUpdatedAt, lyricsAndChords });
    revalidateAdminChart(trackId);
    return actionSuccess(null);
  } catch (error) {
    return handleTrackServiceError(error, "Chart not found.");
  }
}

function revalidateAdminChart(trackId: string) {
  revalidatePath(`/track/${trackId}`);
  revalidatePath("/admin/chart-approvals");
  revalidatePath("/annotation");
  revalidatePath("/annotation/submissions");
  revalidatePath("/browse");
  revalidatePath("/");
}

export async function copyPublicAnnotation(
  trackId: string,
): Promise<ActionResult<TrackActionData>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure(
      "UNAUTHENTICATED",
      "Sign in to save this annotation as your own.",
    );
  }

  if (!isTrackId(trackId)) {
    return actionFailure("VALIDATION_ERROR", "The track is invalid.");
  }

  try {
    const track = await TrackService.copyPublicTrackToPersonalLibrary(
      userId,
      trackId,
    );
    return actionSuccess({ trackId: track.id });
  } catch (error: unknown) {
    return handleTrackServiceError(error, "Annotation not found.");
  }
}

export async function submitForReview(
  trackId: string,
): Promise<ActionResult<TrackActionData>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure(
      "UNAUTHENTICATED",
      "Sign in to submit this annotation for review.",
    );
  }

  if (!isTrackId(trackId)) {
    return actionFailure("VALIDATION_ERROR", "The track is invalid.");
  }

  try {
    const track = await TrackService.submitTrackForPublicReview(userId, trackId);
    await notifyReviewers(userId, track.id, track.submissionId);
    return actionSuccess({ trackId: track.id });
  } catch (error: unknown) {
    return handleTrackServiceError(error, "Annotation not found.");
  }
}

export async function publishAsAdmin(
  trackId: string,
): Promise<ActionResult<TrackActionData>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to publish this track.");
  }

  if (!isTrackId(trackId)) {
    return actionFailure("VALIDATION_ERROR", "The track is invalid.");
  }

  try {
    const track = await TrackService.publishAdminTrack(userId, trackId);
    return actionSuccess({ trackId: track.id });
  } catch (error: unknown) {
    return handleTrackServiceError(error, "Track not found.");
  }
}

export async function reviewSubmittedChart(
  trackId: string,
  trackRevision: string,
  annotationRevision: string,
  input: unknown,
): Promise<ActionResult<{ email: "sent" | "unconfigured" | "failed" | null }>> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return actionFailure("UNAUTHENTICATED", "Sign in to review a chart.");

  const trackUpdatedAt = parseReviewRevision(trackRevision);
  const annotationUpdatedAt = parseReviewRevision(annotationRevision);
  if (!isTrackId(trackId) || trackId.length > 255 || !trackUpdatedAt || !annotationUpdatedAt) {
    return actionFailure("VALIDATION_ERROR", "Open the chart again before reviewing.");
  }
  const decision = parseChartReviewDecision(input);
  if (!decision) return actionFailure("VALIDATION_ERROR", "Enter review notes and valid chart text before saving.");

  let reviewId: string | null;
  try {
    ({ reviewId } = await TrackService.reviewSubmittedTrack({ userId, trackId, trackUpdatedAt, annotationUpdatedAt, decision }));
  } catch (error: unknown) {
    return handleTrackServiceError(error, "Submission not found.");
  }

  revalidatePath("/admin/chart-approvals");
  revalidatePath("/annotation");
  revalidatePath("/annotation/submissions");
  revalidatePath("/browse");
  revalidatePath("/");
  revalidatePath(`/track/${trackId}`);
  if (decision.kind === "save" || !reviewId) return actionSuccess({ email: null });

  if (decision.kind !== "reject") {
    try {
      const email = await TrackService.deliverChartApprovalEmail(userId, trackId, reviewId);
      return actionSuccess({ email });
    } catch {
      console.warn("Approval email failed after review was committed.");
      return actionSuccess({ email: "failed" });
    }
  }

  try {
    const email = await TrackService.deliverChartRejectionEmail(userId, trackId, reviewId);
    revalidatePath("/admin/chart-approvals");
    return actionSuccess({ email });
  } catch (error) {
    if (error instanceof TrackAnnotationServiceError && ["CONFLICT", "FORBIDDEN"].includes(error.code)) {
      return actionSuccess({ email: "failed" });
    }
    throw error;
  }
}

export async function retryChartRejectionEmail(
  trackId: string,
  reviewId: string,
): Promise<ActionResult<{ email: "sent" | "unconfigured" | "failed" }>> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return actionFailure("UNAUTHENTICATED", "Sign in to resend a review email.");
  if (!isTrackId(trackId) || trackId.length > 255 || typeof reviewId !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(reviewId)) {
    return actionFailure("VALIDATION_ERROR", "Open the rejected chart again before retrying.");
  }

  try {
    const email = await TrackService.deliverChartRejectionEmail(userId, trackId, reviewId);
    revalidatePath("/admin/chart-approvals");
    return actionSuccess({ email });
  } catch (error: unknown) {
    return handleTrackServiceError(error, "Rejection not found.");
  }
}

export async function dismissChartApprovalNotice(trackId: string, noticeId: string): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return actionFailure("UNAUTHENTICATED", "Sign in to dismiss an approval notice.");
  if (!isTrackId(trackId) || trackId.length > 255 || typeof noticeId !== "string" ||
    (noticeId !== "legacy" && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(noticeId))) {
    return actionFailure("VALIDATION_ERROR", "Refresh your submissions before dismissing this notice.");
  }

  try {
    await TrackService.dismissChartApprovalNotice(userId, trackId, noticeId);
  } catch (error: unknown) {
    return handleTrackServiceError(error, "Approval notice not found.");
  }

  revalidatePath("/annotation/submissions");
  return actionSuccess(null);
}

export async function dismissAllChartApprovalNotices(): Promise<ActionResult<{ dismissed: number; skipped: number }>> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return actionFailure("UNAUTHENTICATED", "Sign in to dismiss approval notices.");
  try {
    const result = await TrackService.dismissAllChartApprovalNotices(userId);
    revalidatePath("/annotation/submissions");
    return actionSuccess(result);
  } catch (error: unknown) {
    return handleTrackServiceError(error, "Approval notices not found.");
  }
}

function parseChartReviewDecision(input: unknown): Parameters<typeof TrackService.reviewSubmittedTrack>[0]["decision"] | null {
  if (!isRecord(input)) return null;
  if (input.kind === "approve") return { kind: "approve" };
  if (input.kind === "save") {
    if (typeof input.lyricsAndChords !== "string" || !input.lyricsAndChords.trim() || input.lyricsAndChords.length > 100_000) return null;
    return { kind: "save", lyricsAndChords: input.lyricsAndChords };
  }
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (!note || note.length > 2000) return null;
  if (input.kind === "reject") return { kind: "reject", note };
  if (input.kind !== "correct" || typeof input.lyricsAndChords !== "string" || !input.lyricsAndChords.trim() || input.lyricsAndChords.length > 100_000) return null;
  return { kind: "correct", lyricsAndChords: input.lyricsAndChords, note };
}

function parseReviewRevision(value: unknown): Date | null {
  if (typeof value !== "string" || value.length !== 24) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value ? date : null;
}

async function notifyReviewers(ownerId: string, trackId: string, submissionId: string) {
  revalidatePath("/admin/chart-approvals");
  revalidatePath("/annotation/submissions");
  revalidatePath("/annotation");
  revalidatePath(`/track/${trackId}`);
  revalidatePath("/");
  try {
    await TrackService.deliverChartSubmissionEmails(ownerId, trackId, submissionId);
  } catch {
    console.warn("Submission email failed after submission was saved.");
  }
}

function revalidateCustomArrangement(entry: { id: string; setListId: string } | null): void {
  if (!entry) return;
  revalidatePath(`/setlists/${entry.setListId}`);
  revalidatePath(`/setlists/${entry.setListId}/tracks/${entry.id}`, "layout");
  revalidatePath("/events/[eventId]/playlists/[eventSetListId]/stage", "page");
}

async function getAuthenticatedUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user?.id ?? null;
}

function handleTrackServiceError<T>(
  error: unknown,
  notFoundMessage: string,
): ActionResult<T> {
  if (!(error instanceof TrackAnnotationServiceError)) {
    throw error;
  }

  if (error.code === "NOT_FOUND") {
    return actionFailure("NOT_FOUND", notFoundMessage);
  }

  if (error.code === "FORBIDDEN") {
    return actionFailure("FORBIDDEN", error.message);
  }

  if (error.code === "CONFLICT") return actionFailure("CONFLICT", error.message);

  return actionFailure("VALIDATION_ERROR", error.message);
}

function isCreateInput(
  value: unknown,
): value is CreateTrackAnnotationActionInput {
  if (!isRecord(value)) {
    return false;
  }

  const stringFields = [
    "title",
    "artistName",
    "key",
    "timeSignature",
    "tuning",
    "youtubeLink",
    "spotifyLink",
    "lyricsAndChords",
    "notes",
  ];

  return (
    stringFields.every((field) => typeof value[field] === "string") &&
    (value.musicFileId === null || typeof value.musicFileId === "string") &&
    isNullableNumber(value.capo) &&
    isNullableNumber(value.tempo) &&
    Array.isArray(value.tags) &&
    Array.isArray(value.additionalArtists)
  );
}

function isTrackDetailsInput(
  value: unknown,
): value is SaveTrackDetailsActionInput {
  if (!isRecord(value)) {
    return false;
  }

  const stringFields = [
    "trackId",
    "title",
    "artistName",
    "key",
    "timeSignature",
    "tuning",
    "youtubeLink",
    "spotifyLink",
  ];

  return (
    stringFields.every((field) => typeof value[field] === "string") &&
    isNullableNumber(value.capo) &&
    isNullableNumber(value.tempo) &&
    Array.isArray(value.tags) &&
    Array.isArray(value.additionalArtists)
  );
}

function isTrackAnnotationInput(
  value: unknown,
): value is SaveTrackAnnotationActionInput {
  return (
    isRecord(value) &&
    typeof value.trackId === "string" &&
    typeof value.lyricsAndChords === "string" &&
    typeof value.notes === "string"
  );
}

function isTrackId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value));
}

function emptyToNull(value: string): string | null {
  const normalized = value.trim();
  return normalized || null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
