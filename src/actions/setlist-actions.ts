"use server";

import "server-only";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { fromEventWallTime } from "@/lib/music/event-wall-time";
import { EventServiceError, shareSetList, stopSetListSharing } from "@/services/event-service";
import { dispatchAfterMutation } from "@/services/notification-service";
import { headers } from "next/headers";

import { actionFailure, actionSuccess, type ActionResult } from "@/lib/actions";
import { auth } from "@/lib/auth";
import {
  MAX_SETLIST_TRANSPOSE,
  parseSetListTrackArrangement,
} from "@/lib/setlists/setlist-track-settings";
import {
  SetListService,
  SetListServiceError,
} from "@/services/setlist-service";
import type {
  ChangeSetListTrackSectionsInput,
  MoveSetListTrackInput,
  CopySetListTrackArrangementInput,
  ReorderSetListTracksInput,
  SaveSetListTrackArrangementInput,
  SaveSetListTrackTransposeInput,
  SetListDetailsInput,
  UpdateSetListDetailsInput,
} from "@/types/setlist";

type SetListIdData = {
  setListId: string;
};

export async function createTrackCopy(
  setListId: string,
  setListTrackId: string,
): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to update this setlist.");
  }
  if (!isId(setListId) || !isId(setListTrackId)) {
    return actionFailure("VALIDATION_ERROR", "The selected setlist track is invalid.");
  }
  try {
    await SetListService.createSetListTrackCopy({
      ownerId: userId,
      setListId,
      setListTrackId,
    });
    revalidateSetList(setListId);
    revalidatePath(`/setlists/${setListId}/tracks/${setListTrackId}`, "layout");
    revalidatePath("/events/[eventId]/playlists/[eventSetListId]/stage", "page");
    return actionSuccess(null);
  } catch (error: unknown) {
    return handleSetListServiceError(error);
  }
}

export async function resetTrackCopy(
  setListId: string,
  setListTrackId: string,
): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to update this setlist.");
  }
  if (!isId(setListId) || !isId(setListTrackId)) {
    return actionFailure("VALIDATION_ERROR", "The selected setlist track is invalid.");
  }
  try {
    await SetListService.resetSetListTrackCopy({
      ownerId: userId,
      setListId,
      setListTrackId,
    });
    revalidateSetList(setListId);
    revalidatePath(`/setlists/${setListId}/tracks/${setListTrackId}`, "layout");
    revalidatePath("/events/[eventId]/playlists/[eventSetListId]/stage", "page");
    return actionSuccess(null);
  } catch (error: unknown) {
    return handleSetListServiceError(error);
  }
}

type ShareInput = {
  source: SetListDetailsInput | { setListId: string };
  groupId: string;
  target: { eventId: string } | { title: string; wallTime: string; timezone: string; place: string };
};

export async function shareWithBand(input: ShareInput): Promise<ActionResult<SetListIdData>> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return actionFailure("UNAUTHENTICATED", "Sign in to share a setlist.");
  if (!isRecord(input) || !isRecord(input.source) || !isRecord(input.target) || !isId(input.groupId)) {
    return actionFailure("VALIDATION_ERROR", "Choose a band and event.");
  }

  const { source, target } = input;
  if ("setListId" in source ? !isId(source.setListId) : !isSetListDetailsInput(source)) {
    return actionFailure("VALIDATION_ERROR", "Check the setlist details.");
  }
  let destination: Parameters<typeof shareSetList>[3];
  if ("eventId" in target) {
    if (!isId(target.eventId)) return actionFailure("VALIDATION_ERROR", "Select an event.");
    destination = { eventId: target.eventId };
  } else {
    if (typeof target.title !== "string" || typeof target.place !== "string" ||
        typeof target.wallTime !== "string" || typeof target.timezone !== "string" || target.timezone.length > 100) {
      return actionFailure("VALIDATION_ERROR", "Check the event details.");
    }
    const startDate = fromEventWallTime(target.wallTime, target.timezone);
    if (!startDate) return actionFailure("VALIDATION_ERROR", "Choose a valid local date and time.");
    destination = { title: target.title, place: target.place, startDate, timezone: target.timezone };
  }
  try {
    const result = await shareSetList(userId, source, input.groupId, destination);
    if (!("eventId" in destination)) after(dispatchAfterMutation);
    refreshSharing(result.setListId);
    return actionSuccess({ setListId: result.setListId });
  } catch (error: unknown) {
    if (error instanceof EventServiceError) {
      return actionFailure(error.code === "INVALID_INPUT" ? "VALIDATION_ERROR" : error.code, error.message);
    }
    return handleSetListServiceError(error);
  }
}

export async function stopSharing(setListId: string, assignmentId: string): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return actionFailure("UNAUTHENTICATED", "Sign in to manage sharing.");
  if (!isId(setListId) || !isId(assignmentId)) return actionFailure("VALIDATION_ERROR", "Invalid assignment.");
  try {
    await stopSetListSharing(userId, setListId, assignmentId);
    refreshSharing(setListId);
    return actionSuccess(null);
  } catch (error: unknown) {
    if (error instanceof EventServiceError) return actionFailure("NOT_FOUND", error.message);
    throw error;
  }
}

function refreshSharing(setListId: string): void {
  revalidateSetList(setListId);
  revalidatePath("/");
  revalidatePath("/events", "layout");
  revalidatePath("/bands", "layout");
  revalidatePath("/setlists/bands/[assignmentId]", "layout");
}

export async function createNew(
  input: SetListDetailsInput,
): Promise<ActionResult<SetListIdData>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to create a setlist.");
  }

  if (!isSetListDetailsInput(input)) {
    return actionFailure("VALIDATION_ERROR", "The setlist details are invalid.");
  }

  try {
    const setList = await SetListService.createSetList({
      ...input,
      ownerId: userId,
    });
    revalidatePath("/setlists");
    return actionSuccess({ setListId: setList.id });
  } catch (error: unknown) {
    return handleSetListServiceError(error);
  }
}

export async function saveDetails(
  input: UpdateSetListDetailsInput,
): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to update this setlist.");
  }

  if (!isUpdateSetListDetailsInput(input)) {
    return actionFailure("VALIDATION_ERROR", "The setlist details are invalid.");
  }

  try {
    await SetListService.updateSetListDetails({ ...input, ownerId: userId });
    revalidateSetList(input.setListId);
    return actionSuccess(null);
  } catch (error: unknown) {
    return handleSetListServiceError(error);
  }
}

export async function deleteSetList(
  setListId: string,
): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to delete this setlist.");
  }

  if (!isId(setListId)) {
    return actionFailure("VALIDATION_ERROR", "The selected setlist is invalid.");
  }

  try {
    await SetListService.deleteSetList({ ownerId: userId, setListId });
    revalidatePath("/setlists");
    return actionSuccess(null);
  } catch (error: unknown) {
    return handleSetListServiceError(error);
  }
}

export async function addTrack(
  setListId: string,
  trackId: string,
  addAgain = false,
): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to update this setlist.");
  }

  if (!isId(setListId) || !isId(trackId) || typeof addAgain !== "boolean") {
    return actionFailure("VALIDATION_ERROR", "The selected track is invalid.");
  }

  try {
    await SetListService.addTrackToSetList({
      ownerId: userId,
      setListId,
      trackId,
      addAgain,
    });
    revalidateSetList(setListId);
    return actionSuccess(null);
  } catch (error: unknown) {
    return handleSetListServiceError(error);
  }
}

export async function removeTrack(
  setListId: string,
  setListTrackId: string,
): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to update this setlist.");
  }

  if (!isId(setListId) || !isId(setListTrackId)) {
    return actionFailure("VALIDATION_ERROR", "The selected track is invalid.");
  }

  try {
    await SetListService.removeTrackFromSetList({
      ownerId: userId,
      setListId,
      setListTrackId,
    });
    revalidateSetList(setListId);
    return actionSuccess(null);
  } catch (error: unknown) {
    return handleSetListServiceError(error);
  }
}

export async function moveTrack(
  input: MoveSetListTrackInput,
): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to update this setlist.");
  }

  if (!isMoveSetListTrackInput(input)) {
    return actionFailure("VALIDATION_ERROR", "The track move is invalid.");
  }

  try {
    await SetListService.moveSetListTrack({ ...input, ownerId: userId });
    revalidateSetList(input.setListId);
    return actionSuccess(null);
  } catch (error: unknown) {
    return handleSetListServiceError(error);
  }
}

export async function reorderTracks(
  input: ReorderSetListTracksInput,
): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to update this setlist.");
  }

  if (!isReorderSetListTracksInput(input)) {
    return actionFailure("VALIDATION_ERROR", "The track order is invalid.");
  }

  try {
    await SetListService.reorderSetListTracks({ ...input, ownerId: userId });
    revalidateSetList(input.setListId);
    return actionSuccess(null);
  } catch (error: unknown) {
    return handleSetListServiceError(error);
  }
}

export async function changeTrackSections(
  input: ChangeSetListTrackSectionsInput,
): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return actionFailure("UNAUTHENTICATED", "Sign in to arrange this track.");
  if (!isRecord(input) || !isId(input.setListId) || !isId(input.setListTrackId) ||
      typeof input.expectedSource !== "string" || input.expectedSource.length > 100_000 ||
      !isRecord(input.operation) || !Number.isInteger(input.operation.sectionIndex) ||
      (input.operation.type !== "duplicate" && input.operation.type !== "move" && input.operation.type !== "delete") ||
      (input.operation.type === "move" && !Number.isInteger(input.operation.targetIndex))) {
    return actionFailure("VALIDATION_ERROR", "The section change is invalid.");
  }
  try {
    await SetListService.changeSetListTrackSections({ ...input, ownerId: userId });
    revalidateSetList(input.setListId);
    revalidatePath(`/setlists/${input.setListId}/tracks/${input.setListTrackId}`, "layout");
    revalidatePath("/events/[eventId]/playlists/[eventSetListId]/stage", "page");
    return actionSuccess(null);
  } catch (error: unknown) {
    return handleSetListServiceError(error);
  }
}

export async function saveTrackArrangement(
  input: SaveSetListTrackArrangementInput,
): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to update this arrangement.");
  }

  const arrangement = parseSetListTrackArrangement({
    arrangement: input?.arrangement,
  });

  if (
    !input ||
    !isId(input.setListId) ||
    !isId(input.setListTrackId) ||
    !arrangement
  ) {
    return actionFailure("VALIDATION_ERROR", "The arrangement details are invalid.");
  }

  try {
    await SetListService.saveSetListTrackArrangement({
      ownerId: userId,
      setListId: input.setListId,
      setListTrackId: input.setListTrackId,
      arrangement,
    });
    revalidateSetList(input.setListId);
    return actionSuccess(null);
  } catch (error: unknown) {
    return handleSetListServiceError(error);
  }
}

export async function saveTrackTranspose(
  input: SaveSetListTrackTransposeInput,
): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to update this setlist.");
  }

  if (
    !input ||
    !isId(input.setListId) ||
    !isId(input.setListTrackId) ||
    !Number.isInteger(input.transposeSemitones) ||
    Math.abs(input.transposeSemitones) > MAX_SETLIST_TRANSPOSE
  ) {
    return actionFailure("VALIDATION_ERROR", "The transpose value is invalid.");
  }

  try {
    await SetListService.saveSetListTrackTranspose({
      ownerId: userId,
      ...input,
    });
    revalidateSetList(input.setListId);
    revalidatePath(`/setlists/${input.setListId}/tracks/${input.setListTrackId}`);
    revalidatePath("/events/[eventId]", "page");
    revalidatePath(
      "/events/[eventId]/playlists/[eventSetListId]/stage",
      "page",
    );
    return actionSuccess(null);
  } catch (error: unknown) {
    return handleSetListServiceError(error);
  }
}

export async function copyTrackArrangement(
  input: CopySetListTrackArrangementInput,
): Promise<ActionResult<null>> {
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return actionFailure("UNAUTHENTICATED", "Sign in to copy this arrangement.");
  }

  if (
    !input ||
    !isId(input.sourceSetListId) ||
    !isId(input.sourceSetListTrackId) ||
    !isId(input.targetSetListId)
  ) {
    return actionFailure("VALIDATION_ERROR", "The selected arrangement is invalid.");
  }

  try {
    await SetListService.copySetListTrackArrangement({
      ownerId: userId,
      ...input,
    });
    revalidateSetList(input.targetSetListId);
    return actionSuccess(null);
  } catch (error: unknown) {
    return handleSetListServiceError(error);
  }
}

async function getAuthenticatedUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user?.id ?? null;
}

function revalidateSetList(setListId: string): void {
  revalidatePath("/setlists");
  revalidatePath(`/setlists/${setListId}`);
}

function handleSetListServiceError<T>(error: unknown): ActionResult<T> {
  if (!(error instanceof SetListServiceError)) {
    throw error;
  }

  if (error.code === "NOT_FOUND") {
    return actionFailure("NOT_FOUND", error.message);
  }

  if (error.code === "FORBIDDEN") {
    return actionFailure("FORBIDDEN", error.message);
  }

  if (error.code === "CONFLICT") {
    return actionFailure("CONFLICT", error.message);
  }

  return actionFailure("VALIDATION_ERROR", error.message);
}

function isSetListDetailsInput(value: unknown): value is SetListDetailsInput {
  return (
    isRecord(value) &&
    typeof value.title === "string" &&
    typeof value.description === "string"
  );
}

function isUpdateSetListDetailsInput(
  value: unknown,
): value is UpdateSetListDetailsInput {
  return (
    isRecord(value) &&
    isId(value.setListId) &&
    typeof value.title === "string" &&
    typeof value.description === "string"
  );
}

function isMoveSetListTrackInput(
  value: unknown,
): value is MoveSetListTrackInput {
  return (
    isRecord(value) &&
    isId(value.setListId) &&
    isId(value.setListTrackId) &&
    (value.direction === "up" || value.direction === "down")
  );
}

function isReorderSetListTracksInput(
  value: unknown,
): value is ReorderSetListTracksInput {
  return (
    isRecord(value) &&
    isId(value.setListId) &&
    Array.isArray(value.setListTrackIds) &&
    value.setListTrackIds.every(isId)
  );
}

function isId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
