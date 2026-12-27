import "server-only";

import { randomUUID } from "node:crypto";

import {
  MusicFileStatus,
  Prisma,
  PublicityStatus,
  TrackAnnotationType,
  UserRole,
  VisibilityStatus,
} from "@/generated/prisma/client";
import {
  MUSICAL_KEYS,
  MAX_TRACK_TAGS,
  TRACK_JOIN_PHRASES,
  TRACK_TAGS,
  TRACK_TUNINGS,
  type TrackJoinPhrase,
} from "@/lib/music/track-options";
import prisma from "@/lib/prisma";
import { sendChartRejectionEmail, sendChartWorkflowEmail, type ChartReviewEmailResult } from "@/services/chart-review-email-service";

export type TemporaryTrackArtist = {
  artistName: string;
  joinPhrase: TrackJoinPhrase;
};

const MUSICAL_KEY_SET = new Set<string>(MUSICAL_KEYS);
const TRACK_TUNING_SET = new Set<string>(TRACK_TUNINGS);
const TRACK_TAG_SET = new Set<string>(TRACK_TAGS);
const TRACK_SUPER_ADMIN_EMAIL = "yaigmakushtenov@gmail.com";

export class TrackDeletionServiceError extends Error {
  constructor(
    public readonly code: "FORBIDDEN" | "NOT_FOUND" | "IN_USE" | "CONFLICT",
    options?: ErrorOptions,
  ) {
    super("Chord chart deletion failed.", options);
    this.name = "TrackDeletionServiceError";
  }
}

export async function isTrackSuperAdmin(userId: string, client: Pick<Prisma.TransactionClient, "betterAuthUser"> = prisma): Promise<boolean> {
  const user = await client.betterAuthUser.findUnique({
    where: { id: userId },
    select: { email: true, emailVerified: true },
  });
  return Boolean(user?.emailVerified && user.email.toLowerCase() === TRACK_SUPER_ADMIN_EMAIL);
}

export async function deleteTrackAsSuperAdmin(userId: string, trackId: string): Promise<void> {
  const actingUserId = requireText(userId, "userId", 255);
  const normalizedTrackId = requireText(trackId, "trackId", 255);
  try {
    await prisma.$transaction(async (transaction) => {
      const user = await transaction.betterAuthUser.findUnique({
        where: { id: actingUserId },
        select: { email: true, emailVerified: true },
      });
      if (!user?.emailVerified || user.email.toLowerCase() !== TRACK_SUPER_ADMIN_EMAIL) {
        throw new TrackDeletionServiceError("FORBIDDEN");
      }
      const track = await transaction.track.findUnique({
        where: { id: normalizedTrackId },
        select: { id: true },
      });
      if (!track) throw new TrackDeletionServiceError("NOT_FOUND");
      const result = await transaction.track.deleteMany({
        where: {
          id: normalizedTrackId,
          copyForEntryId: null,
          setListTracks: { none: {} },
          setListCopies: { none: {} },
        },
      });
      if (result.count !== 1) throw new TrackDeletionServiceError("IN_USE");
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      throw new TrackDeletionServiceError("CONFLICT", { cause: error });
    }
    throw error;
  }
}

const trackAnnotationSelect = {
  id: true,
  lyricsAndChords: true,
  type: true,
  notes: true,
  formatVersion: true,
  updatedAt: true,
} satisfies Prisma.TrackAnnotationSelect;

const annotationTrackSelect = {
  id: true,
  ownerId: true,
  title: true,
  artistName: true,
  key: true,
  capo: true,
  tempo: true,
  timeSignature: true,
  tuning: true,
  youtubeLink: true,
  spotifyLink: true,
  tags: true,
  metadata: true,
  visibilityStatus: true,
  publicityStatus: true,
  copyForEntry: { select: { id: true, setListId: true } },
  owner: {
    select: { role: true },
  },
  updatedAt: true,
  musicFile: {
    select: {
      id: true,
      originalFileName: true,
      metadata: true,
    },
  },
  annotation: {
    select: trackAnnotationSelect,
  },
} satisfies Prisma.TrackSelect;

const personalTrackSelect = {
  id: true,
  title: true,
  artistName: true,
  key: true,
  tuning: true,
  tags: true,
  visibilityStatus: true,
  publicityStatus: true,
  updatedAt: true,
  musicFileId: true,
} satisfies Prisma.TrackSelect;

const browseTrackSelect = {
  id: true,
  ownerId: true,
  title: true,
  artistName: true,
  key: true,
  tuning: true,
  youtubeLink: true,
  spotifyLink: true,
} satisfies Prisma.TrackSelect;

const dashboardPublicTrackSelect = {
  id: true,
  title: true,
  artistName: true,
  key: true,
  createdAt: true,
  youtubeLink: true,
  spotifyLink: true,
  annotation: {
    select: {
      type: true,
    },
  },
} satisfies Prisma.TrackSelect;

const copySourceTrackSelect = {
  id: true,
  title: true,
  artistName: true,
  key: true,
  capo: true,
  tempo: true,
  timeSignature: true,
  tuning: true,
  youtubeLink: true,
  spotifyLink: true,
  tags: true,
  metadata: true,
  annotation: {
    select: {
      type: true,
      lyricsAndChords: true,
      formatVersion: true,
    },
  },
} satisfies Prisma.TrackSelect;

export type AnnotationTrack = Prisma.TrackGetPayload<{
  select: typeof annotationTrackSelect;
}>;

export type PersonalTrackRecord = Prisma.TrackGetPayload<{
  select: typeof personalTrackSelect;
}>;

export type BrowseTrackRecord = Prisma.TrackGetPayload<{
  select: typeof browseTrackSelect;
}>;

export type DashboardPublicTrackRecord = Prisma.TrackGetPayload<{
  select: typeof dashboardPublicTrackSelect;
}>;

export type SaveTrackDetailsInput = {
  ownerId: string;
  trackId: string;
  title: string;
  artistName: string;
  key: string | null;
  capo: number | null;
  tempo: number | null;
  timeSignature: string | null;
  tuning: string | null;
  youtubeLink: string | null;
  spotifyLink: string | null;
  tags: string[];
  additionalArtists: TemporaryTrackArtist[];
};

export type SaveTrackAnnotationInput = {
  ownerId: string;
  trackId: string;
  lyricsAndChords: string;
  notes: string;
};

export type CreateTrackWithAnnotationInput = Omit<
  SaveTrackDetailsInput,
  "trackId"
> &
  Omit<SaveTrackAnnotationInput, "ownerId" | "trackId"> & {
    musicFileId: string | null;
  };

export class TrackAnnotationServiceError extends Error {
  constructor(
    public readonly code: "FORBIDDEN" | "INVALID_INPUT" | "NOT_FOUND" | "CONFLICT",
    message: string,
  ) {
    super(message);
    this.name = "TrackAnnotationServiceError";
  }
}

export class TrackAudioServiceError extends Error {
  constructor(
    public readonly code: "NOT_FOUND" | "AUDIO_UNAVAILABLE" | "ALREADY_ATTACHED" | "CONFLICT",
    options?: ErrorOptions,
  ) {
    super("Track audio attachment failed.", options);
    this.name = "TrackAudioServiceError";
  }
}

export async function attachTrackAudio(input: {
  ownerId: string;
  trackId: string;
  musicFileId: string;
}): Promise<{ copyForEntry: { id: string; setListId: string } | null }> {
  const ownerId = requireText(input.ownerId, "ownerId", 255);
  const trackId = requireText(input.trackId, "trackId", 255);
  const musicFileId = requireText(input.musicFileId, "musicFileId", 255);

  try {
    return await prisma.$transaction(async (transaction) => {
      const track = await transaction.track.findFirst({
        where: editableTrackWhere(ownerId, trackId),
        select: {
          id: true,
          musicFileId: true,
          copyForEntry: { select: { id: true, setListId: true } },
        },
      });

      if (!track) throw new TrackAudioServiceError("NOT_FOUND");
      if (track.musicFileId === musicFileId) return { copyForEntry: track.copyForEntry };
      if (track.musicFileId !== null) throw new TrackAudioServiceError("ALREADY_ATTACHED");

      const musicFile = await transaction.musicFile.findFirst({
        where: { id: musicFileId, ownerId, status: MusicFileStatus.READY, track: { is: null } },
        select: { id: true },
      });

      if (!musicFile) throw new TrackAudioServiceError("AUDIO_UNAVAILABLE");

      const result = await transaction.track.updateMany({
        where: { ...editableTrackWhere(ownerId, trackId), musicFileId: null },
        data: { musicFileId: musicFile.id },
      });

      if (result.count !== 1) throw new TrackAudioServiceError("CONFLICT");
      return { copyForEntry: track.copyForEntry };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2002" || error.code === "P2034")) {
      throw new TrackAudioServiceError("CONFLICT", { cause: error });
    }
    throw error;
  }
}

export async function createTrackWithAnnotation(
  input: CreateTrackWithAnnotationInput,
): Promise<AnnotationTrack> {
  const ownerId = requireText(input.ownerId, "ownerId", 255);
  const musicFileId = optionalText(input.musicFileId, "musicFileId", 255);
  const details = validateTrackDetailsValues(input);
  const annotation = validateAnnotationValues(input);

  return prisma.$transaction(async (transaction) => {
    const owner = await transaction.betterAuthUser.findUnique({
      where: { id: ownerId },
      select: { role: true },
    });

    if (!owner) {
      throw new TrackAnnotationServiceError("NOT_FOUND", "User not found.");
    }

    if (musicFileId) {
      const musicFile = await transaction.musicFile.findFirst({
        where: {
          id: musicFileId,
          ownerId,
          status: MusicFileStatus.READY,
          track: { is: null },
        },
        select: { id: true },
      });

      if (!musicFile) {
        throw new TrackAnnotationServiceError(
          "INVALID_INPUT",
          "The selected audio file is unavailable or already attached.",
        );
      }
    }

    const isAdmin = owner.role === UserRole.ADMIN;
    const [primaryArtist, additionalArtists] = isAdmin
      ? await Promise.all([
          findOrCreateArtist(transaction, details.artistName),
          Promise.all(
            details.additionalArtists.map(async (artist) => ({
              artistId: (await findOrCreateArtist(transaction, artist.artistName))
                .id,
              joinPhrase: artist.joinPhrase,
            })),
          ),
        ])
      : [null, []];

    return transaction.track.create({
      data: {
        ownerId,
        musicFileId,
        artistId: primaryArtist?.id,
        title: details.title,
        artistName: details.artistName,
        key: details.key,
        capo: details.capo,
        tempo: details.tempo,
        timeSignature: details.timeSignature,
        tuning: details.tuning,
        youtubeLink: details.youtubeLink,
        spotifyLink: details.spotifyLink,
        tags: details.tags,
        metadata: {
          additionalArtists: details.additionalArtists,
        },
        visibilityStatus: isAdmin
          ? VisibilityStatus.PUBLIC
          : VisibilityStatus.PRIVATE,
        publicityStatus: isAdmin
          ? PublicityStatus.APPROVED
          : PublicityStatus.PRIVATE,
        additionalArtists: isAdmin
          ? {
              create: additionalArtists,
            }
          : undefined,
        annotation: {
          create: {
            type: TrackAnnotationType.CHORDS,
            lyricsAndChords: annotation.lyricsAndChords,
            notes: annotation.notes,
          },
        },
      },
      select: annotationTrackSelect,
    });
  });
}

async function findOrCreateArtist(
  transaction: Prisma.TransactionClient,
  name: string,
): Promise<{ id: string }> {
  const artist = await transaction.artist.findFirst({
    where: {
      name: {
        equals: name,
        mode: Prisma.QueryMode.insensitive,
      },
    },
    select: { id: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  return (
    artist ??
    transaction.artist.create({
      data: { name },
      select: { id: true },
    })
  );
}

export async function getAnnotationTrack(
  ownerId: string,
  trackId: string,
): Promise<AnnotationTrack | null> {
  return prisma.track.findFirst({
    where: {
      id: requireText(trackId, "trackId", 255),
      ownerId: requireText(ownerId, "ownerId", 255),
      visibilityStatus: { not: VisibilityStatus.SETLIST_ONLY },
    },
    select: annotationTrackSelect,
  });
}

export async function getCustomArrangementTrack(
  ownerId: string,
  setListId: string,
  setListTrackId: string,
): Promise<AnnotationTrack | null> {
  const actingOwnerId = requireText(ownerId, "ownerId", 255);
  const entryId = requireText(setListTrackId, "setListTrackId", 255);
  const entry = await prisma.setListTrack.findFirst({
    where: {
      id: entryId,
      setListId: requireText(setListId, "setListId", 255),
      setList: { ownerId: actingOwnerId },
      track: {
        ownerId: actingOwnerId,
        visibilityStatus: VisibilityStatus.SETLIST_ONLY,
        copyForEntryId: entryId,
      },
    },
    select: { track: { select: annotationTrackSelect } },
  });
  return entry?.track ?? null;
}

function editableTrackWhere(ownerId: string, trackId: string): Prisma.TrackWhereInput {
  return {
    id: trackId,
    ownerId,
    OR: [
      { visibilityStatus: { not: VisibilityStatus.SETLIST_ONLY } },
      {
        visibilityStatus: VisibilityStatus.SETLIST_ONLY,
        copyForEntry: { trackId, setList: { ownerId } },
      },
    ],
  };
}

async function clearCustomArrangementOverrides(
  transaction: Prisma.TransactionClient,
  track: {
    visibilityStatus: VisibilityStatus;
    copyForEntry: { id: string; settings: Prisma.JsonValue } | null;
  },
): Promise<void> {
  if (track.visibilityStatus !== VisibilityStatus.SETLIST_ONLY || !track.copyForEntry) return;
  const settings = toMetadataObject(track.copyForEntry.settings);
  if (!("arrangement" in settings)) return;
  const updatedSettings = { ...settings };
  delete updatedSettings.arrangement;
  await transaction.setListTrack.update({
    where: { id: track.copyForEntry.id },
    data: { settings: updatedSettings as Prisma.InputJsonObject },
  });
}

export async function getViewableAnnotationTrack(
  trackId: string,
  viewerId: string | null,
): Promise<AnnotationTrack | null> {
  const visibilityWhere: Prisma.TrackWhereInput = viewerId
    ? {
        OR: [
          { ownerId: requireText(viewerId, "viewerId", 255) },
          {
            visibilityStatus: VisibilityStatus.PUBLIC,
            publicityStatus: PublicityStatus.APPROVED,
          },
        ],
      }
    : {
        visibilityStatus: VisibilityStatus.PUBLIC,
        publicityStatus: PublicityStatus.APPROVED,
      };

  return prisma.track.findFirst({
    where: {
      id: requireText(trackId, "trackId", 255),
      annotation: { isNot: null },
      visibilityStatus: { not: VisibilityStatus.SETLIST_ONLY },
      ...visibilityWhere,
    },
    select: annotationTrackSelect,
  });
}

export async function listPersonalAnnotationTracks(
  ownerId: string,
): Promise<PersonalTrackRecord[]> {
  return prisma.track.findMany({
    where: {
      ownerId: requireText(ownerId, "ownerId", 255),
      visibilityStatus: { not: VisibilityStatus.SETLIST_ONLY },
      annotation: { isNot: null },
    },
    select: personalTrackSelect,
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 100,
  });
}

export async function listDashboardPublicTracks(): Promise<
  DashboardPublicTrackRecord[]
> {
  return prisma.track.findMany({
    where: {
      visibilityStatus: VisibilityStatus.PUBLIC,
      publicityStatus: PublicityStatus.APPROVED,
      annotation: { isNot: null },
    },
    select: dashboardPublicTrackSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 12,
  });
}

export async function searchViewableTracks(
  viewerId: string | null,
  query: string,
): Promise<BrowseTrackRecord[]> {
  const normalizedViewerId = viewerId
    ? requireText(viewerId, "viewerId", 255)
    : null;
  const normalizedQuery = query.trim().slice(0, 100);
  const accessWhere: Prisma.TrackWhereInput = normalizedViewerId
    ? {
        OR: [
          { ownerId: normalizedViewerId },
          {
            visibilityStatus: VisibilityStatus.PUBLIC,
            publicityStatus: PublicityStatus.APPROVED,
          },
        ],
      }
    : {
        visibilityStatus: VisibilityStatus.PUBLIC,
        publicityStatus: PublicityStatus.APPROVED,
      };
  const searchWhere: Prisma.TrackWhereInput = normalizedQuery
    ? {
        OR: [
          {
            title: {
              contains: normalizedQuery,
              mode: Prisma.QueryMode.insensitive,
            },
          },
          {
            artistName: {
              contains: normalizedQuery,
              mode: Prisma.QueryMode.insensitive,
            },
          },
        ],
      }
    : {};

  return prisma.track.findMany({
    where: {
      annotation: { isNot: null },
      AND: [accessWhere, searchWhere],
      visibilityStatus: { not: VisibilityStatus.SETLIST_ONLY },
    },
    select: browseTrackSelect,
    orderBy: [{ title: "asc" }, { id: "asc" }],
    take: 100,
  });
}

export async function listArtistNames(): Promise<string[]> {
  const artists = await prisma.artist.findMany({
    select: { name: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: 2_000,
  });
  const uniqueNames = new Map<string, string>();

  for (const artist of artists) {
    const normalizedName = artist.name.toLowerCase();

    if (!uniqueNames.has(normalizedName)) {
      uniqueNames.set(normalizedName, artist.name);
    }
  }

  return [...uniqueNames.values()];
}

const pendingReviewWhere = {
  visibilityStatus: VisibilityStatus.PRIVATE,
  publicityStatus: PublicityStatus.PENDING,
  annotation: { isNot: null },
} satisfies Prisma.TrackWhereInput;

type ChartReviewFeedback = {
  id: string;
  decision: "corrected" | "rejected";
  note: string;
  emailSent: boolean;
  title?: string;
};

export function getChartReviewFeedback(metadata: Prisma.JsonValue): ChartReviewFeedback | null {
  const feedback: unknown = isRecord(metadata) ? metadata.chartReview : null;
  if (!isRecord(feedback) || typeof feedback.id !== "string" || typeof feedback.note !== "string" ||
    (feedback.decision !== "corrected" && feedback.decision !== "rejected")) return null;
  return {
    id: feedback.id,
    decision: feedback.decision,
    note: feedback.note,
    emailSent: feedback.emailSent === true,
    ...(typeof feedback.title === "string" ? { title: feedback.title } : {}),
  };
}

type PersonalChartReviewQueue = "pending" | "approved" | "rejected";

const publicApprovalWhere = {
  visibilityStatus: VisibilityStatus.PUBLIC,
  publicityStatus: PublicityStatus.APPROVED,
} satisfies Prisma.TrackWhereInput;

const visibleApprovalNoticeWhere = {
  ...publicApprovalWhere,
  OR: [
    { metadata: { path: ["chartApproval", "dismissed"], equals: false } },
    {
      metadata: { path: ["chartApproval"], equals: Prisma.AnyNull },
      OR: [
        { owner: { role: UserRole.USER } },
        { metadata: { path: ["chartReview", "decision"], equals: "corrected" } },
      ],
    },
  ],
} satisfies Prisma.TrackWhereInput;

function getApprovalNoticeId(metadata: Prisma.JsonValue): string {
  const notice = isRecord(metadata) ? metadata.chartApproval : null;
  return isRecord(notice) && typeof notice.id === "string" ? notice.id : "legacy";
}

export async function listPersonalChartSubmissions(ownerId: string, queue: PersonalChartReviewQueue, offset: number) {
  const pageSize = 30;
  const statusFilter = queue === "approved" ? visibleApprovalNoticeWhere : {
    ...pendingReviewWhere,
    publicityStatus: queue === "rejected" ? PublicityStatus.REJECTED : PublicityStatus.PENDING,
  };
  const tracks = await prisma.track.findMany({
    where: {
      ownerId: requireText(ownerId, "ownerId", 255),
      annotation: { isNot: null },
      ...statusFilter,
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    skip: offset,
    take: pageSize + 1,
    select: { id: true, title: true, artistName: true, metadata: queue !== "pending" },
  });

  return {
    items: tracks.slice(0, pageSize).map((track) => {
      const feedback = queue === "pending" ? null : getChartReviewFeedback(track.metadata);
      return {
        id: track.id,
        title: track.title,
        artistName: track.artistName,
        note: (queue === "approved" && feedback?.decision === "corrected") ||
          (queue === "rejected" && feedback?.decision === "rejected") ? feedback.note : null,
        noticeId: queue === "approved" ? getApprovalNoticeId(track.metadata) : null,
      };
    }),
    previousOffset: offset >= pageSize ? offset - pageSize : null,
    nextOffset: tracks.length > pageSize ? offset + pageSize : null,
  };
}

export async function dismissChartApprovalNotice(ownerId: string, trackId: string, noticeId: string): Promise<void> {
  const where = {
    id: trackId,
    ownerId,
    annotation: { isNot: null },
    ...visibleApprovalNoticeWhere,
  };
  const track = await prisma.track.findFirst({ where, select: { metadata: true, updatedAt: true } });
  if (!track || getApprovalNoticeId(track.metadata) !== noticeId) {
    throw new TrackAnnotationServiceError("CONFLICT", "This approval notice is no longer current. Refresh your submissions.");
  }

  const result = await prisma.track.updateMany({
    where: {
      ...where,
      updatedAt: track.updatedAt,
      AND: [{ metadata: { equals: track.metadata ?? Prisma.JsonNull } }],
    },
    data: {
      updatedAt: track.updatedAt,
      metadata: { ...toMetadataObject(track.metadata), chartApproval: { ...(isRecord(toMetadataObject(track.metadata).chartApproval) ? toMetadataObject(track.metadata).chartApproval as Prisma.InputJsonObject : {}), id: noticeId, dismissed: true } },
    },
  });
  if (result.count !== 1) throw new TrackAnnotationServiceError("CONFLICT", "This approval notice changed. Refresh your submissions.");
}

export async function dismissAllChartApprovalNotices(ownerId: string): Promise<{ dismissed: number; skipped: number }> {
  const where = { ownerId: requireText(ownerId, "ownerId", 255), annotation: { isNot: null }, ...visibleApprovalNoticeWhere };
  const tracks = await prisma.track.findMany({ where, select: { id: true, metadata: true, updatedAt: true } });
  if (!tracks.length) return { dismissed: 0, skipped: 0 };
  const results = await prisma.$transaction(tracks.map((track) => {
    const metadata = toMetadataObject(track.metadata);
    const notice = metadata.chartApproval;
    return prisma.track.updateMany({
      where: { ...where, id: track.id, updatedAt: track.updatedAt, AND: [{ metadata: { equals: track.metadata ?? Prisma.JsonNull } }] },
      data: {
        updatedAt: track.updatedAt,
        metadata: { ...metadata, chartApproval: { ...(isRecord(notice) ? notice as Prisma.InputJsonObject : {}), id: getApprovalNoticeId(track.metadata), dismissed: true } },
      },
    });
  }));
  const dismissed = results.reduce((sum, result) => sum + result.count, 0);
  return { dismissed, skipped: tracks.length - dismissed };
}

async function canReviewTracks(client: Pick<Prisma.TransactionClient, "betterAuthUser">, userId: string): Promise<boolean> {
  const user = await client.betterAuthUser.findUnique({ where: { id: userId }, select: { role: true } });
  return user?.role === UserRole.ADMIN;
}

const adminEditableWhere = {
  annotation: { isNot: null },
  OR: [pendingReviewWhere, publicApprovalWhere],
} satisfies Prisma.TrackWhereInput;

const adminEditableSelect = {
  id: true, title: true, artistName: true, key: true, capo: true, tempo: true,
  timeSignature: true, tuning: true, youtubeLink: true, spotifyLink: true,
  tags: true, metadata: true, visibilityStatus: true, publicityStatus: true,
  updatedAt: true, annotation: { select: { lyricsAndChords: true, updatedAt: true } },
} satisfies Prisma.TrackSelect;

export type AdminEditableTrack = Prisma.TrackGetPayload<{ select: typeof adminEditableSelect }>;

async function canEditSubmittedCharts(client: Pick<Prisma.TransactionClient, "betterAuthUser">, userId: string): Promise<boolean> {
  const user = await client.betterAuthUser.findUnique({
    where: { id: userId }, select: { role: true, email: true, emailVerified: true },
  });
  return user?.role === UserRole.ADMIN || Boolean(user?.emailVerified && user.email.toLowerCase() === TRACK_SUPER_ADMIN_EMAIL);
}

export async function isChartReviewer(userId: string): Promise<boolean> {
  return canEditSubmittedCharts(prisma, userId);
}

export async function getAdminEditableTrack(userId: string, trackId: string): Promise<AdminEditableTrack | null> {
  if (!(await canEditSubmittedCharts(prisma, userId))) return null;
  return prisma.track.findFirst({
    where: { id: requireText(trackId, "trackId", 255), ...adminEditableWhere },
    select: adminEditableSelect,
  });
}

export async function saveAdminSubmittedTrackDetails(input: SaveTrackDetailsInput & { trackUpdatedAt: Date }): Promise<{ updatedAt: Date }> {
  const values = validateTrackDetails(input);
  try {
    return await prisma.$transaction(async (transaction) => {
      if (!(await canEditSubmittedCharts(transaction, values.ownerId))) {
        throw new TrackAnnotationServiceError("FORBIDDEN", "Only admins can edit submitted charts.");
      }
      const where = { id: values.trackId, updatedAt: input.trackUpdatedAt, ...adminEditableWhere };
      const track = await transaction.track.findFirst({ where, select: { metadata: true, visibilityStatus: true, publicityStatus: true } });
      if (!track) throw new TrackAnnotationServiceError("CONFLICT", "The chart is unavailable or changed. Reload before saving.");

      const isPublic = track.visibilityStatus === VisibilityStatus.PUBLIC && track.publicityStatus === PublicityStatus.APPROVED;
      const [primaryArtist, additionalArtists] = isPublic ? await Promise.all([
        findOrCreateArtist(transaction, values.artistName),
        Promise.all(values.additionalArtists.map(async (artist) => ({
          artistId: (await findOrCreateArtist(transaction, artist.artistName)).id,
          joinPhrase: artist.joinPhrase,
        }))),
      ]) : [null, []];
      return transaction.track.update({
        where: { ...where, AND: [{ metadata: { equals: track.metadata ?? Prisma.JsonNull } }] },
        data: {
          title: values.title, artistName: values.artistName, key: values.key, capo: values.capo,
          tempo: values.tempo, timeSignature: values.timeSignature, tuning: values.tuning,
          youtubeLink: values.youtubeLink, spotifyLink: values.spotifyLink, tags: values.tags,
          ...(isPublic ? { artistId: primaryArtist?.id, additionalArtists: { deleteMany: {}, create: additionalArtists } } : {}),
          metadata: { ...toMetadataObject(track.metadata), additionalArtists: values.additionalArtists },
        },
        select: { updatedAt: true },
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2025", "P2034"].includes(error.code)) {
      throw new TrackAnnotationServiceError("CONFLICT", "This chart changed. Reload before saving.");
    }
    throw error;
  }
}

export async function saveAdminSubmittedTrackAnnotation(input: {
  userId: string; trackId: string; trackUpdatedAt: Date; annotationUpdatedAt: Date; lyricsAndChords: string;
}): Promise<void> {
  const text = boundedText(input.lyricsAndChords, "Chart", 100_000);
  if (!text.trim()) throw new TrackAnnotationServiceError("INVALID_INPUT", "Enter chart text before saving.");
  try {
    await prisma.$transaction(async (transaction) => {
      if (!(await canEditSubmittedCharts(transaction, input.userId))) {
        throw new TrackAnnotationServiceError("FORBIDDEN", "Only admins can edit submitted charts.");
      }
      const where = { id: input.trackId, updatedAt: input.trackUpdatedAt, ...adminEditableWhere };
      if (!(await transaction.track.findFirst({ where, select: { id: true } }))) {
        throw new TrackAnnotationServiceError("CONFLICT", "The chart is unavailable or changed. Reload before saving.");
      }
      const annotation = await transaction.trackAnnotation.updateMany({
        where: { trackId: input.trackId, updatedAt: input.annotationUpdatedAt },
        data: { lyricsAndChords: text },
      });
      if (annotation.count !== 1) throw new TrackAnnotationServiceError("CONFLICT", "This chart changed. Reload before saving.");
      await transaction.track.update({ where, data: { updatedAt: new Date() }, select: { id: true } });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2025", "P2034"].includes(error.code)) {
      throw new TrackAnnotationServiceError("CONFLICT", "This chart changed. Reload before saving.");
    }
    throw error;
  }
}

export async function getAdminChartReviewQueue(userId: string, offset: number, trackId: string | null, rejected = false) {
  if (!(await canReviewTracks(prisma, userId))) return null;

  const pageSize = 30;
  const where = rejected ? { ...pendingReviewWhere, publicityStatus: PublicityStatus.REJECTED } : pendingReviewWhere;
  const [tracks, selectedTrack] = await Promise.all([
    trackId ? [] : prisma.track.findMany({
      where,
      orderBy: [{ updatedAt: rejected ? "desc" : "asc" }, { id: "asc" }],
      skip: offset,
      take: pageSize + 1,
      select: { id: true, title: true, artistName: true, owner: { select: { name: true } } },
    }),
    trackId ? prisma.track.findFirst({
      where: { id: trackId, ...where },
      select: {
        id: true,
        title: true,
        artistName: true,
        key: true,
        updatedAt: true,
        metadata: true,
        owner: { select: { name: true } },
        annotation: { select: { lyricsAndChords: true, updatedAt: true } },
      },
    }) : null,
  ]);

  return {
    tracks: tracks.slice(0, pageSize),
    selectedTrack,
    previousOffset: offset >= pageSize ? offset - pageSize : null,
    nextOffset: tracks.length > pageSize ? offset + pageSize : null,
  };
}

export async function submitTrackForPublicReview(
  ownerId: string,
  trackId: string,
): Promise<AnnotationTrack & { submissionId: string }> {
  const normalizedOwnerId = requireText(ownerId, "ownerId", 255);
  const normalizedTrackId = requireText(trackId, "trackId", 255);
  const result = await prisma.track.updateMany({
    where: {
      id: normalizedTrackId,
      ownerId: normalizedOwnerId,
      visibilityStatus: VisibilityStatus.PRIVATE,
      publicityStatus: {
        in: [PublicityStatus.PRIVATE, PublicityStatus.REJECTED],
      },
      annotation: { isNot: null },
    },
    data: { publicityStatus: PublicityStatus.PENDING },
  });

  if (result.count === 0) {
    throw new TrackAnnotationServiceError(
      "INVALID_INPUT",
      "This annotation cannot be submitted for review.",
    );
  }

  const track = await prisma.track.findUnique({
    where: { id: normalizedTrackId },
    select: annotationTrackSelect,
  });

  if (!track) {
    throw new Error("Submitted annotation track could not be loaded.");
  }

  return { ...track, submissionId: randomUUID() };
}

export async function copyPublicTrackToPersonalLibrary(
  ownerId: string,
  sourceTrackId: string,
): Promise<AnnotationTrack> {
  const normalizedOwnerId = requireText(ownerId, "ownerId", 255);
  const normalizedSourceTrackId = requireText(
    sourceTrackId,
    "sourceTrackId",
    255,
  );

  return prisma.$transaction(async (transaction) => {
    const source = await transaction.track.findFirst({
      where: {
        id: normalizedSourceTrackId,
        ownerId: { not: normalizedOwnerId },
        visibilityStatus: VisibilityStatus.PUBLIC,
        publicityStatus: PublicityStatus.APPROVED,
        annotation: { isNot: null },
      },
      select: copySourceTrackSelect,
    });

    if (!source?.annotation) {
      throw new TrackAnnotationServiceError(
        "NOT_FOUND",
        "Public annotation not found.",
      );
    }

    return transaction.track.create({
      data: {
        ownerId: normalizedOwnerId,
        title: source.title,
        artistName: source.artistName,
        key: source.key,
        capo: source.capo,
        tempo: source.tempo,
        timeSignature: source.timeSignature,
        tuning: source.tuning,
        youtubeLink: source.youtubeLink,
        spotifyLink: source.spotifyLink,
        tags: source.tags,
        visibilityStatus: VisibilityStatus.PRIVATE,
        metadata: {
          additionalArtists: getTemporaryTrackArtists(source.metadata),
          copiedFromTrackId: source.id,
        },
        annotation: {
          create: {
            type: source.annotation.type,
            lyricsAndChords: source.annotation.lyricsAndChords,
            notes: "",
            formatVersion: source.annotation.formatVersion,
          },
        },
      },
      select: annotationTrackSelect,
    });
  });
}

export async function saveTrackDetails(
  input: SaveTrackDetailsInput,
): Promise<AnnotationTrack & { submissionId: string | null }> {
  const values = validateTrackDetails(input);

  return prisma.$transaction(async (transaction) => {
    const currentTrack = await transaction.track.findFirst({
      where: editableTrackWhere(values.ownerId, values.trackId),
      select: {
        id: true,
        metadata: true,
        updatedAt: true,
        visibilityStatus: true,
        publicityStatus: true,
        copyForEntry: { select: { id: true, settings: true } },
        owner: {
          select: { role: true },
        },
      },
    });

    if (!currentTrack) {
      throw new TrackAnnotationServiceError("NOT_FOUND", "Track not found.");
    }

    const metadata = toMetadataObject(currentTrack.metadata);
    const remainsAdminApproved =
      currentTrack.owner.role === UserRole.ADMIN &&
      currentTrack.visibilityStatus === VisibilityStatus.PUBLIC &&
      currentTrack.publicityStatus === PublicityStatus.APPROVED;
    const [primaryArtist, additionalArtists] = remainsAdminApproved
      ? await Promise.all([
          findOrCreateArtist(transaction, values.artistName),
          Promise.all(
            values.additionalArtists.map(async (artist) => ({
              artistId: (await findOrCreateArtist(transaction, artist.artistName))
                .id,
              joinPhrase: artist.joinPhrase,
            })),
          ),
        ])
      : [null, []];

    await clearCustomArrangementOverrides(transaction, currentTrack);

    const publicationUpdate = getPublicationUpdateAfterEdit(currentTrack);
    const updatedTrack = await transaction.track.update({
      where: { id: currentTrack.id, updatedAt: currentTrack.updatedAt },
      data: {
        title: values.title,
        artistName: values.artistName,
        key: values.key,
        capo: values.capo,
        tempo: values.tempo,
        timeSignature: values.timeSignature,
        tuning: values.tuning,
        youtubeLink: values.youtubeLink,
        spotifyLink: values.spotifyLink,
        tags: values.tags,
        ...publicationUpdate,
        artistId: remainsAdminApproved ? primaryArtist?.id : undefined,
        additionalArtists: remainsAdminApproved
          ? {
              deleteMany: {},
              create: additionalArtists,
            }
          : undefined,
        metadata: {
          ...metadata,
          additionalArtists: values.additionalArtists,
        },
      },
      select: annotationTrackSelect,
    });

    const followUp = getPublicationUpdateAfterEdit(updatedTrack);
    const result = followUp ? await transaction.track.update({
      where: { id: updatedTrack.id },
      data: followUp,
      select: annotationTrackSelect,
    }) : updatedTrack;
    return { ...result, submissionId: publicationUpdate || followUp ? randomUUID() : null };
  }).catch((error: unknown) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2025", "P2034"].includes(error.code)) {
      throw new TrackAnnotationServiceError("CONFLICT", "This chart changed. Reload it before saving.");
    }
    throw error;
  });
}

export async function saveTrackAnnotation(
  input: SaveTrackAnnotationInput,
): Promise<AnnotationTrack & { submissionId: string | null }> {
  const ownerId = requireText(input.ownerId, "ownerId", 255);
  const trackId = requireText(input.trackId, "trackId", 255);
  const values = validateAnnotationValues(input);

  return prisma.$transaction(async (transaction) => {
    const track = await transaction.track.findFirst({
      where: editableTrackWhere(ownerId, trackId),
      select: {
        id: true,
        visibilityStatus: true,
        publicityStatus: true,
        copyForEntry: { select: { id: true, settings: true } },
        owner: {
          select: { role: true },
        },
      },
    });

    if (!track) {
      throw new TrackAnnotationServiceError("NOT_FOUND", "Track not found.");
    }

    await transaction.trackAnnotation.upsert({
      where: { trackId: track.id },
      create: {
        trackId: track.id,
        type: TrackAnnotationType.CHORDS,
        lyricsAndChords: values.lyricsAndChords,
        notes: values.notes,
      },
      update: {
        lyricsAndChords: values.lyricsAndChords,
        notes: values.notes,
      },
      select: { id: true },
    });

    let submissionId: string | null = null;
    if (track.owner.role !== UserRole.ADMIN && track.visibilityStatus !== VisibilityStatus.SETLIST_ONLY) {
      const transition = await transaction.track.updateMany({
        where: { id: track.id, publicityStatus: PublicityStatus.APPROVED, visibilityStatus: VisibilityStatus.PUBLIC },
        data: { visibilityStatus: VisibilityStatus.PRIVATE, publicityStatus: PublicityStatus.PENDING },
      });
      if (transition.count === 1) submissionId = randomUUID();
    }

    await clearCustomArrangementOverrides(transaction, track);

    const updatedTrack = await transaction.track.findUnique({
      where: { id: track.id },
      select: annotationTrackSelect,
    });

    if (!updatedTrack) {
      throw new Error("Updated annotation track could not be loaded.");
    }

    return { ...updatedTrack, submissionId };
  });
}

export async function publishAdminTrack(
  ownerId: string,
  trackId: string,
): Promise<AnnotationTrack> {
  const normalizedOwnerId = requireText(ownerId, "ownerId", 255);
  const normalizedTrackId = requireText(trackId, "trackId", 255);

  return prisma.$transaction(async (transaction) => {
    const track = await transaction.track.findFirst({
      where: {
        id: normalizedTrackId,
        ownerId: normalizedOwnerId,
        visibilityStatus: { not: VisibilityStatus.SETLIST_ONLY },
        annotation: { isNot: null },
      },
      select: {
        artistName: true,
        metadata: true,
        owner: {
          select: { role: true },
        },
      },
    });

    if (!track) {
      throw new TrackAnnotationServiceError("NOT_FOUND", "Track not found.");
    }

    if (track.owner.role !== UserRole.ADMIN) {
      throw new TrackAnnotationServiceError(
        "FORBIDDEN",
        "Only an admin can publish this track directly.",
      );
    }

    return transaction.track.update({
      where: { id: normalizedTrackId },
      data: await getTrackPublicationData(transaction, track),
      select: annotationTrackSelect,
    });
  });
}

type ReviewDecision =
  | { kind: "approve" }
  | { kind: "save"; lyricsAndChords: string }
  | { kind: "correct"; lyricsAndChords: string; note: string }
  | { kind: "reject"; note: string };

export async function reviewSubmittedTrack(input: {
  userId: string;
  trackId: string;
  trackUpdatedAt: Date;
  annotationUpdatedAt: Date;
  decision: ReviewDecision;
}): Promise<{ reviewId: string | null }> {
  const { decision } = input;
  try {
    return await prisma.$transaction(async (transaction) => {
      if (!(await canReviewTracks(transaction, input.userId))) {
        throw new TrackAnnotationServiceError("FORBIDDEN", "Only admins can review charts.");
      }

      const where = { id: input.trackId, updatedAt: input.trackUpdatedAt, ...pendingReviewWhere };
      const track = await transaction.track.findFirst({ where, select: { title: true, artistName: true, metadata: true } });
      if (!track) throw new TrackAnnotationServiceError("CONFLICT", "This submission changed or was already reviewed. Open it again before continuing.");

      const annotation = await transaction.trackAnnotation.updateMany({
        where: { trackId: input.trackId, updatedAt: input.annotationUpdatedAt },
        data: decision.kind === "correct" || decision.kind === "save" ? { lyricsAndChords: decision.lyricsAndChords } : { updatedAt: input.annotationUpdatedAt },
      });
      if (annotation.count !== 1) throw new TrackAnnotationServiceError("CONFLICT", "This chart changed. Open it again before continuing.");

      if (decision.kind === "save") {
        await transaction.track.update({ where, data: { updatedAt: new Date() }, select: { id: true } });
        return { reviewId: null };
      }

      const metadata = { ...toMetadataObject(track.metadata) };
      const reviewId = randomUUID();
      if (decision.kind === "approve") {
        delete metadata.chartReview;
      } else {
        metadata.chartReview = {
          id: reviewId,
          decision: decision.kind === "correct" ? "corrected" : "rejected",
          note: decision.note,
          ...(decision.kind === "reject" ? { title: track.title } : {}),
          emailSent: false,
        };
      }
      const publication = decision.kind === "reject"
        ? { publicityStatus: PublicityStatus.REJECTED }
        : await getTrackPublicationData(transaction, track);
      if (decision.kind === "reject") {
        delete metadata.chartApproval;
      } else {
        metadata.chartApproval = { id: reviewId, dismissed: false };
      }

      await transaction.track.update({
        where,
        data: { ...publication, metadata },
        select: { id: true },
      });
      return { reviewId };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2025", "P2034"].includes(error.code)) {
      throw new TrackAnnotationServiceError("CONFLICT", "This submission changed or was already reviewed. Open it again before continuing.");
    }
    throw error;
  }
}

export async function deliverChartSubmissionEmails(ownerId: string, trackId: string, submissionId: string): Promise<void> {
  const track = await prisma.track.findFirst({
    where: { id: trackId, ownerId, ...pendingReviewWhere },
    select: { title: true },
  });
  if (!track) return;
  const admins = await prisma.betterAuthUser.findMany({
    where: { role: UserRole.ADMIN, emailVerified: true, id: { not: ownerId } },
    select: { id: true, email: true },
  });
  const results = await Promise.all(admins.map((admin) =>
    sendChartWorkflowEmail({
      kind: "submitted", noticeId: submissionId, recipientId: admin.id,
      recipientEmail: admin.email, title: track.title, trackId,
    })
  ));
  if (results.includes("failed")) console.warn("One or more submission emails could not be delivered.");
}

export async function deliverChartApprovalEmail(userId: string, trackId: string, reviewId: string): Promise<ChartReviewEmailResult> {
  if (!(await canReviewTracks(prisma, userId))) return "failed";
  const track = await prisma.track.findFirst({
    where: { id: trackId, ...publicApprovalWhere },
    select: { title: true, metadata: true, owner: { select: { id: true, email: true, emailVerified: true } } },
  });
  if (!track?.owner.emailVerified || getApprovalNoticeId(track.metadata) !== reviewId) return "failed";
  return sendChartWorkflowEmail({
    kind: "approved", noticeId: reviewId, recipientId: track.owner.id,
    recipientEmail: track.owner.email, title: track.title, trackId,
  });
}

export async function deliverChartRejectionEmail(userId: string, trackId: string, reviewId: string): Promise<ChartReviewEmailResult> {
  if (!(await canReviewTracks(prisma, userId))) throw new TrackAnnotationServiceError("FORBIDDEN", "Only admins can send review email.");

  const where = { id: trackId, visibilityStatus: VisibilityStatus.PRIVATE, publicityStatus: PublicityStatus.REJECTED };
  const track = await prisma.track.findFirst({
    where,
    select: { title: true, metadata: true, owner: { select: { email: true, emailVerified: true } } },
  });
  const feedback = track ? getChartReviewFeedback(track.metadata) : null;
  if (!track || feedback?.decision !== "rejected" || feedback.id !== reviewId) {
    throw new TrackAnnotationServiceError("CONFLICT", "This rejection is no longer current.");
  }
  if (feedback.emailSent) return "sent";
  if (!track.owner.emailVerified) return "failed";

  const result = await sendChartRejectionEmail({
    reviewId, ownerEmail: track.owner.email, title: feedback.title ?? track.title, note: feedback.note, trackId,
  });
  if (result !== "sent") return result;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const current = await prisma.track.findFirst({ where, select: { metadata: true, updatedAt: true } });
    const currentFeedback = current ? getChartReviewFeedback(current.metadata) : null;
    if (!current || currentFeedback?.id !== reviewId || currentFeedback.emailSent) return "sent";
    const updated = await prisma.track.updateMany({
      where: { ...where, updatedAt: current.updatedAt },
      data: { updatedAt: current.updatedAt, metadata: { ...toMetadataObject(current.metadata), chartReview: { ...currentFeedback, emailSent: true } } },
    });
    if (updated.count === 1) return "sent";
  }
  return "failed";
}

async function getTrackPublicationData(
  transaction: Prisma.TransactionClient,
  track: { artistName: string; metadata: Prisma.JsonValue },
): Promise<Prisma.TrackUncheckedUpdateInput> {
  const temporaryArtists = getTemporaryTrackArtists(track.metadata);
  const [primaryArtist, additionalArtists] = await Promise.all([
    findOrCreateArtist(transaction, track.artistName),
    Promise.all(temporaryArtists.map(async (artist) => ({
      artistId: (await findOrCreateArtist(transaction, artist.artistName)).id,
      joinPhrase: artist.joinPhrase,
    }))),
  ]);

  return {
    artistId: primaryArtist.id,
    visibilityStatus: VisibilityStatus.PUBLIC,
    publicityStatus: PublicityStatus.APPROVED,
    additionalArtists: { deleteMany: {}, create: additionalArtists },
  };
}

function getPublicationUpdateAfterEdit(track: {
  owner: { role: UserRole };
  visibilityStatus: VisibilityStatus;
  publicityStatus: PublicityStatus;
}) {
  if (
    track.owner.role !== UserRole.ADMIN &&
    track.visibilityStatus === VisibilityStatus.PUBLIC &&
    track.publicityStatus === PublicityStatus.APPROVED
  ) {
    return {
      visibilityStatus: VisibilityStatus.PRIVATE,
      publicityStatus: PublicityStatus.PENDING,
    };
  }

  return undefined;
}

export function getTemporaryTrackArtists(
  metadata: Prisma.JsonValue,
): TemporaryTrackArtist[] {
  if (!isRecord(metadata) || !Array.isArray(metadata.additionalArtists)) {
    return [];
  }

  return metadata.additionalArtists.flatMap((value) => {
    if (
      !isRecord(value) ||
      typeof value.artistName !== "string" ||
      !isTrackJoinPhrase(value.joinPhrase)
    ) {
      return [];
    }

    return [{ artistName: value.artistName, joinPhrase: value.joinPhrase }];
  });
}

function validateTrackDetails(input: SaveTrackDetailsInput) {
  const ownerId = requireText(input.ownerId, "ownerId", 255);
  const trackId = requireText(input.trackId, "trackId", 255);
  const values = validateTrackDetailsValues(input);

  return { ownerId, trackId, ...values };
}

function validateTrackDetailsValues(
  input: Omit<SaveTrackDetailsInput, "ownerId" | "trackId">,
) {
  const title = requireText(input.title, "title", 200);
  const artistName = requireText(input.artistName, "artistName", 200);
  const key = requireText(input.key, "key", 8);
  const timeSignature = optionalText(input.timeSignature, "timeSignature", 16);
  const tuning = requireText(input.tuning, "tuning", 80);
  const youtubeLink = optionalUrl(input.youtubeLink, "youtubeLink");
  const spotifyLink = optionalUrl(input.spotifyLink, "spotifyLink");
  const tags = validateTrackTags(input.tags);

  if (!MUSICAL_KEY_SET.has(key)) {
    throw new TrackAnnotationServiceError("INVALID_INPUT", "Key is invalid.");
  }

  if (!TRACK_TUNING_SET.has(tuning)) {
    throw new TrackAnnotationServiceError(
      "INVALID_INPUT",
      "Tuning is invalid.",
    );
  }

  if (
    input.capo !== null &&
    (!Number.isInteger(input.capo) || input.capo < 0 || input.capo > 12)
  ) {
    throw new TrackAnnotationServiceError(
      "INVALID_INPUT",
      "Capo must be between 0 and 12.",
    );
  }

  if (
    input.tempo !== null &&
    (!Number.isInteger(input.tempo) || input.tempo < 20 || input.tempo > 400)
  ) {
    throw new TrackAnnotationServiceError(
      "INVALID_INPUT",
      "Tempo must be between 20 and 400 BPM.",
    );
  }

  if (!Array.isArray(input.additionalArtists) || input.additionalArtists.length > 10) {
    throw new TrackAnnotationServiceError(
      "INVALID_INPUT",
      "A track can have up to 10 additional artists.",
    );
  }

  const additionalArtists = input.additionalArtists.map((artist) => {
    if (!isRecord(artist)) {
      throw new TrackAnnotationServiceError(
        "INVALID_INPUT",
        "Additional artist is invalid.",
      );
    }

    return {
      artistName: requireText(artist.artistName, "additionalArtistName", 200),
      joinPhrase: requireJoinPhrase(artist.joinPhrase),
    };
  });
  const normalizedNames = new Set([artistName.toLowerCase()]);

  for (const artist of additionalArtists) {
    const normalizedName = artist.artistName.toLowerCase();

    if (normalizedNames.has(normalizedName)) {
      throw new TrackAnnotationServiceError(
        "INVALID_INPUT",
        "Each artist name must be unique.",
      );
    }

    normalizedNames.add(normalizedName);
  }

  return {
    title,
    artistName,
    key,
    capo: input.capo,
    tempo: input.tempo,
    timeSignature,
    tuning,
    youtubeLink,
    spotifyLink,
    tags,
    additionalArtists,
  };
}

function validateTrackTags(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > MAX_TRACK_TAGS) {
    throw new TrackAnnotationServiceError(
      "INVALID_INPUT",
      `Select up to ${MAX_TRACK_TAGS} track tags.`,
    );
  }

  const tags = value.map((tag) => {
    if (typeof tag !== "string" || !TRACK_TAG_SET.has(tag)) {
      throw new TrackAnnotationServiceError(
        "INVALID_INPUT",
        "A selected track tag is invalid.",
      );
    }

    return tag;
  });

  if (new Set(tags).size !== tags.length) {
    throw new TrackAnnotationServiceError(
      "INVALID_INPUT",
      "Track tags must be unique.",
    );
  }

  return tags;
}

function validateAnnotationValues(
  input: Pick<SaveTrackAnnotationInput, "lyricsAndChords" | "notes">,
) {
  return {
    lyricsAndChords: boundedText(
      input.lyricsAndChords,
      "lyricsAndChords",
      100_000,
    ),
    notes: boundedText(input.notes, "notes", 20_000),
  };
}

function requireJoinPhrase(value: unknown): TrackJoinPhrase {
  if (!isTrackJoinPhrase(value)) {
    throw new TrackAnnotationServiceError(
      "INVALID_INPUT",
      "Join phrase is invalid.",
    );
  }

  return value;
}

function isTrackJoinPhrase(value: unknown): value is TrackJoinPhrase {
  return TRACK_JOIN_PHRASES.some((phrase) => phrase === value);
}

function optionalUrl(value: unknown, field: string): string | null {
  const normalized = optionalText(value, field, 500);

  if (normalized === null) {
    return null;
  }

  try {
    const url = new URL(normalized);

    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new Error("Unsupported URL protocol.");
    }
  } catch {
    throw new TrackAnnotationServiceError("INVALID_INPUT", `${field} is invalid.`);
  }

  return normalized;
}

function requireText(value: unknown, field: string, maxLength: number): string {
  const normalized = boundedText(value, field, maxLength).trim();

  if (!normalized) {
    throw new TrackAnnotationServiceError("INVALID_INPUT", `${field} is required.`);
  }

  return normalized;
}

function optionalText(
  value: unknown,
  field: string,
  maxLength: number,
): string | null {
  if (value === null || value === undefined) {
    return null;
  }

  const normalized = boundedText(value, field, maxLength).trim();
  return normalized || null;
}

function boundedText(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== "string" || value.length > maxLength) {
    throw new TrackAnnotationServiceError("INVALID_INPUT", `${field} is invalid.`);
  }

  return value;
}

function toMetadataObject(metadata: Prisma.JsonValue): Prisma.InputJsonObject {
  if (!isRecord(metadata)) {
    return {};
  }

  return metadata as Prisma.InputJsonObject;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const TrackService = {
  isTrackSuperAdmin,
  deleteTrackAsSuperAdmin,
  attachTrackAudio,
  getCustomArrangementTrack,
  copyPublicTrackToPersonalLibrary,
  createTrackWithAnnotation,
  getAdminChartReviewQueue,
  isChartReviewer,
  getAdminEditableTrack,
  saveAdminSubmittedTrackDetails,
  saveAdminSubmittedTrackAnnotation,
  getAnnotationTrack,
  getTemporaryTrackArtists,
  getViewableAnnotationTrack,
  listDashboardPublicTracks,
  listPersonalAnnotationTracks,
  listPersonalChartSubmissions,
  dismissChartApprovalNotice,
  dismissAllChartApprovalNotices,
  publishAdminTrack,
  reviewSubmittedTrack,
  deliverChartRejectionEmail,
  deliverChartSubmissionEmails,
  deliverChartApprovalEmail,
  listArtistNames,
  searchViewableTracks,
  saveTrackAnnotation,
  saveTrackDetails,
  submitTrackForPublicReview,
};
