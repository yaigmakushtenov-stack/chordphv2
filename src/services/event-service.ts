import "server-only";

import { isEventTimeZone } from "@/lib/music/event-wall-time";

import {
  GroupMembershipStatus,
  GroupRole,
  NotificationType,
  Prisma,
  PublicityStatus,
  VisibilityStatus,
} from "@/generated/prisma/client";
import { createSetList } from "@/services/setlist-service";
import prisma from "@/lib/prisma";
import { trackMediaSelect } from "@/services/track-media-service";
import { queueNotifications } from "@/services/notification-service";

const MAX_EVENT_TITLE_LENGTH = 120;
const MAX_EVENT_DESCRIPTION_LENGTH = 1_000;
const MAX_LOCATION_TEXT_LENGTH = 255;
const MAX_TIMEZONE_LENGTH = 100;
const MAX_EVENT_SETLISTS = 100;

const eventSummarySelect = {
  id: true,
  ownerId: true,
  title: true,
  description: true,
  startDate: true,
  endDate: true,
  place: true,
  timezone: true,
  locationAddress: true,
  latitude: true,
  longitude: true,
  updatedAt: true,
  _count: {
    select: {
      eventSetLists: true,
    },
  },
} satisfies Prisma.EventSelect;

const eventDetailSelect = {
  id: true,
  ownerId: true,
  title: true,
  description: true,
  startDate: true,
  endDate: true,
  place: true,
  timezone: true,
  locationAddress: true,
  latitude: true,
  longitude: true,
  updatedAt: true,
  eventSetLists: {
    orderBy: [{ orderNumber: "asc" as const }, { id: "asc" as const }],
    select: {
      id: true,
      setListId: true,
      orderNumber: true,
      setList: {
        select: {
          id: true,
          ownerId: true,
          title: true,
          description: true,
          tracks: {
            where: {
              settings: {
                path: ["transposeSemitones"],
                not: 0,
              },
            },
            orderBy: [{ orderNumber: "asc" as const }, { id: "asc" as const }],
            select: {
              id: true,
              settings: true,
              track: {
                select: {
                  title: true,
                  key: true,
                  ownerId: true,
                  visibilityStatus: true,
                  publicityStatus: true,
                },
              },
            },
          },
          _count: {
            select: {
              tracks: true,
            },
          },
        },
      },
      eventGroupSetLists: {
        take: 1,
        orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }],
        select: {
          id: true,
          group: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.EventSelect;

const eventStagePlaylistSelect = {
  id: true,
  eventId: true,
  setListId: true,
  event: {
    select: {
      id: true,
      ownerId: true,
      title: true,
      startDate: true,
      endDate: true,
    },
  },
  setList: {
    select: {
      id: true,
      ownerId: true,
      title: true,
      tracks: {
        orderBy: [{ orderNumber: "asc" as const }, { id: "asc" as const }],
        select: {
          id: true,
          orderNumber: true,
          settings: true,
          track: {
            select: {
              id: true,
              ownerId: true,
              title: true,
              artistName: true,
              key: true,
              capo: true,
              tempo: true,
              timeSignature: true,
              ...trackMediaSelect,
              tuning: true,
              visibilityStatus: true,
              publicityStatus: true,
              annotation: {
                select: {
                  lyricsAndChords: true,
                  notes: true,
                },
              },
            },
          },
        },
      },
    },
  },
  eventGroupSetLists: {
    take: 1,
    orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }],
    select: {
      group: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },
} satisfies Prisma.EventSetListSelect;

export type EventSummaryRecord = Prisma.EventGetPayload<{
  select: typeof eventSummarySelect;
}>;

export type EventDetailRecord = Prisma.EventGetPayload<{
  select: typeof eventDetailSelect;
}>;

export type EventStagePlaylistRecord = Prisma.EventSetListGetPayload<{
  select: typeof eventStagePlaylistSelect;
}>;

export type EventStageAccessRecord = {
  bandId: string | null;
  canLead: boolean;
  eventId: string;
  eventSetListId: string;
  role: GroupRole | null;
  setListId: string;
};

export type CreateEventInput = {
  ownerId: string;
  title: string;
  description?: string;
  startDate: Date;
  endDate?: Date | null;
  place: string;
  groupId?: string | null;
  timezone?: string;
  locationAddress?: string;
  latitude?: number | null;
  longitude?: number | null;
};

export class EventServiceError extends Error {
  constructor(
    public readonly code:
      | "INVALID_INPUT"
      | "NOT_FOUND"
      | "FORBIDDEN"
      | "CONFLICT",
    message: string,
  ) {
    super(message);
    this.name = "EventServiceError";
  }
}

function visibleEvents(userId: string): Prisma.EventWhereInput {
  const member = {
    group: { memberships: { some: { userId, status: GroupMembershipStatus.ACCEPTED } } },
  };
  return {
    OR: [
      { ownerId: userId },
      { eventGroups: { some: member } },
      { eventGroupSetLists: { some: member } },
    ],
  };
}

export async function listCalendarEvents(userId: string) {
  const id = requireId(userId, "userId");
  const membership = { group: { memberships: { some: { userId: id, status: GroupMembershipStatus.ACCEPTED } } } };
  return prisma.event.findMany({
    where: visibleEvents(id),
    select: {
      id: true, ownerId: true, title: true, startDate: true, timezone: true,
      place: true, locationAddress: true,
      eventGroups: {
        where: { OR: [{ event: { ownerId: id } }, membership] },
        select: { group: { select: { name: true } } },
        orderBy: { orderNumber: "asc" },
      },
      _count: {
        select: {
          eventSetLists: {
            where: { OR: [{ event: { ownerId: id } }, { eventGroupSetLists: { some: membership } }] },
          },
        },
      },
    },
    orderBy: [{ startDate: "asc" }, { id: "asc" }],
    take: 100,
  });
}

export async function listEventsForUser(
  userId: string,
): Promise<EventSummaryRecord[]> {
  return prisma.event.findMany({
    where: visibleEvents(requireId(userId, "userId")),
    select: eventSummarySelect,
    orderBy: [{ startDate: "asc" }, { id: "asc" }],
    take: 100,
  });
}

export async function getEventForOwner(
  ownerId: string,
  eventId: string,
): Promise<EventSummaryRecord | null> {
  return prisma.event.findFirst({
    where: {
      id: requireText(eventId, "eventId", 255),
      ownerId: requireText(ownerId, "ownerId", 255),
    },
    select: eventSummarySelect,
  });
}

export async function getEventDetailForOwner(
  ownerId: string,
  eventId: string,
): Promise<EventDetailRecord | null> {
  return prisma.event.findFirst({
    where: {
      id: requireText(eventId, "eventId", 255),
      ownerId: requireText(ownerId, "ownerId", 255),
    },
    select: eventDetailSelect,
  });
}

export async function getEventDetailForUser(
  userId: string,
  eventId: string,
): Promise<EventDetailRecord | null> {
  const normalizedUserId = requireId(userId, "userId");
  const normalizedEventId = requireId(eventId, "eventId");
  const access = await prisma.event.findFirst({
    where: {
      id: normalizedEventId,
      OR: [
        { ownerId: normalizedUserId },
        {
          eventGroups: {
            some: {
              group: {
                memberships: {
                  some: {
                    userId: normalizedUserId,
                    status: GroupMembershipStatus.ACCEPTED,
                  },
                },
              },
            },
          },
        },
        {
          eventGroupSetLists: {
            some: {
              group: {
                memberships: {
                  some: {
                    userId: normalizedUserId,
                    status: GroupMembershipStatus.ACCEPTED,
                  },
                },
              },
            },
          },
        },
      ],
    },
    select: {
      ownerId: true,
      eventGroupSetLists: {
        where: {
          group: {
            memberships: {
              some: {
                userId: normalizedUserId,
                status: GroupMembershipStatus.ACCEPTED,
              },
            },
          },
        },
        select: {
          eventSetList: {
            select: {
              id: true,
            },
          },
        },
      },
    },
  });

  if (!access) {
    return null;
  }

  const accessibleEventSetListIds = access.eventGroupSetLists.map(
    (assignment) => assignment.eventSetList.id,
  );

  return prisma.event.findFirst({
    where: {
      id: normalizedEventId,
    },
    select: {
      ...eventDetailSelect,
      eventSetLists: {
        ...eventDetailSelect.eventSetLists,
        select: {
          ...eventDetailSelect.eventSetLists.select,
          eventGroupSetLists: {
            ...eventDetailSelect.eventSetLists.select.eventGroupSetLists,
            where:
              access.ownerId === normalizedUserId
                ? undefined
                : {
                    group: {
                      memberships: {
                        some: {
                          userId: normalizedUserId,
                          status: GroupMembershipStatus.ACCEPTED,
                        },
                      },
                    },
                  },
          },
        },
        where:
          access.ownerId === normalizedUserId
            ? undefined
            : {
                id: {
                  in: accessibleEventSetListIds,
                },
              },
      },
    },
  });
}

export async function getStagePlaylistForUser(input: {
  userId: string;
  eventId: string;
  eventSetListId: string;
}): Promise<EventStagePlaylistRecord | null> {
  const userId = requireId(input.userId, "userId");

  return prisma.eventSetList.findFirst({
    where: {
      id: requireId(input.eventSetListId, "eventSetListId"),
      eventId: requireId(input.eventId, "eventId"),
      OR: [
        {
          event: {
            ownerId: userId,
          },
          eventGroupSetLists: {
            none: {},
          },
        },
        {
          eventGroupSetLists: {
            some: {
              group: {
                memberships: {
                  some: {
                    userId,
                    status: GroupMembershipStatus.ACCEPTED,
                  },
                },
              },
            },
          },
        },
      ],
    },
    select: eventStagePlaylistSelect,
  });
}

export async function getStageAccessForUser(input: {
  userId: string;
  eventId: string;
  setListId: string;
  bandId: string;
}): Promise<EventStageAccessRecord | null> {
  const userId = requireId(input.userId, "userId");
  const eventId = requireId(input.eventId, "eventId");
  const setListId = requireId(input.setListId, "setListId");
  const bandId = requireId(input.bandId, "bandId");

  const eventSetList = await prisma.eventSetList.findFirst({
    where: {
      eventId,
      setListId,
      eventGroupSetLists: {
        some: {
          eventId,
          groupId: bandId,
          setListId,
          group: {
            memberships: {
              some: {
                userId,
                status: GroupMembershipStatus.ACCEPTED,
              },
            },
          },
        },
      },
    },
    select: {
      id: true,
      eventId: true,
      setListId: true,
      eventGroupSetLists: {
        where: {
          eventId,
          groupId: bandId,
          setListId,
        },
        take: 1,
        select: {
          groupId: true,
          group: {
            select: {
              memberships: {
                where: {
                  userId,
                  status: GroupMembershipStatus.ACCEPTED,
                },
                take: 1,
                select: {
                  role: true,
                },
              },
            },
          },
        },
      },
    },
  });

  const role =
    eventSetList?.eventGroupSetLists[0]?.group.memberships[0]?.role ?? null;

  if (!eventSetList || !role) {
    return null;
  }

  return {
    bandId,
    canLead: canLeadStage(role),
    eventId: eventSetList.eventId,
    eventSetListId: eventSetList.id,
    role,
    setListId: eventSetList.setListId,
  };
}

export function canLeadStage(role: GroupRole | null): boolean {
  return role === GroupRole.OWNER || role === GroupRole.MODERATOR;
}

export function canViewStageTrack(
  ownerId: string,
  track: {
    ownerId: string;
    publicityStatus: PublicityStatus;
    visibilityStatus: VisibilityStatus;
  },
): boolean {
  return (
    track.ownerId === ownerId ||
    (track.visibilityStatus === VisibilityStatus.PUBLIC &&
      track.publicityStatus === PublicityStatus.APPROVED)
  );
}

export async function createEvent(
  input: CreateEventInput,
): Promise<EventSummaryRecord> {
  return prisma.$transaction((transaction) => createEventInTransaction(transaction, input));
}

async function createEventInTransaction(
  transaction: Prisma.TransactionClient,
  input: CreateEventInput,
): Promise<EventSummaryRecord> {
  const startDate = requireDate(input.startDate, "startDate");
  const endDate = optionalDate(input.endDate, "endDate");
  const ownerId = requireId(input.ownerId, "ownerId");
  const groupId =
    input.groupId == null ? null : requireId(input.groupId, "groupId");

  if (endDate && endDate <= startDate) {
    throw new EventServiceError(
      "INVALID_INPUT",
      "End date must be after the start date.",
    );
  }

  let ownerGroupName: string | null = null;
  if (groupId) {
    const membership = await transaction.groupMembership.findUnique({
      where: {
        groupId_userId: {
          groupId,
          userId: ownerId,
        },
      },
      select: { status: true, role: true, group: { select: { name: true } } },
    });

    if (membership?.status !== GroupMembershipStatus.ACCEPTED) {
      throw new EventServiceError(
        "FORBIDDEN",
        "You do not have access to this band.",
      );
    }
    if (membership.role === GroupRole.OWNER) {
      ownerGroupName = membership.group.name;
    }
  }

  const event = await transaction.event.create({
    data: {
      ownerId,
      title: requireText(input.title, "title", MAX_EVENT_TITLE_LENGTH),
      description: optionalText(
        input.description,
        "description",
        MAX_EVENT_DESCRIPTION_LENGTH,
      ),
      startDate,
      endDate,
      place: requireText(input.place, "place", MAX_LOCATION_TEXT_LENGTH),
      timezone: optionalText(
        input.timezone,
        "timezone",
        MAX_TIMEZONE_LENGTH,
      ),
      locationAddress: optionalText(
        input.locationAddress,
        "locationAddress",
        MAX_LOCATION_TEXT_LENGTH,
      ),
      latitude: optionalCoordinate(input.latitude, "latitude", -90, 90),
      longitude: optionalCoordinate(input.longitude, "longitude", -180, 180),
      eventGroups: groupId
        ? {
            create: {
              groupId,
              orderNumber: 1,
            },
          }
        : undefined,
    },
    select: eventSummarySelect,
  });
  if (groupId && ownerGroupName !== null) {
    const members = await transaction.groupMembership.findMany({
      where: {
        groupId,
        status: GroupMembershipStatus.ACCEPTED,
        userId: { not: ownerId },
      },
      select: { userId: true },
    });
    await queueNotifications(transaction, {
      userIds: members.map((member) => member.userId),
      groupId,
      eventId: event.id,
      type: NotificationType.BAND_EVENT_CREATED,
      title: "New band event",
      body: `${ownerGroupName}: ${event.title}`,
      href: `/events/${event.id}`,
    });
  }
  return event;
}

export async function updateEventDetails(input: {
  eventId: string;
  ownerId: string;
  title: string;
  schedule?: { startDate: Date; endDate: Date | null; timezone: string; place: string; locationAddress: string };
}): Promise<void> {
  const schedule = input.schedule;
  const startDate = schedule ? requireDate(schedule.startDate, "startDate") : undefined;
  const endDate = schedule ? optionalDate(schedule.endDate, "endDate") : undefined;
  const timezone = schedule ? requireText(schedule.timezone, "timezone", MAX_TIMEZONE_LENGTH) : undefined;
  if (endDate && startDate && endDate <= startDate) throw new EventServiceError("INVALID_INPUT", "End date must be after the start date.");
  if (timezone && !isEventTimeZone(timezone)) throw new EventServiceError("INVALID_INPUT", "Choose a valid timezone, such as Asia/Manila.");
  const result = await prisma.event.updateMany({
    where: {
      id: requireId(input.eventId, "eventId"),
      ownerId: requireId(input.ownerId, "ownerId"),
    },
    data: {
      title: requireText(input.title, "title", MAX_EVENT_TITLE_LENGTH),
      ...(schedule ? {
        startDate,
        endDate,
        timezone,
        place: requireText(schedule.place, "place", MAX_LOCATION_TEXT_LENGTH),
        locationAddress: optionalText(schedule.locationAddress, "locationAddress", MAX_LOCATION_TEXT_LENGTH),
      } : {}),
    },
  });

  if (result.count === 0) {
    throw new EventServiceError("NOT_FOUND", "Event not found.");
  }
}

export async function deleteEvent(input: {
  eventId: string;
  ownerId: string;
}): Promise<void> {
  const result = await prisma.event.deleteMany({
    where: {
      id: requireId(input.eventId, "eventId"),
      ownerId: requireId(input.ownerId, "ownerId"),
    },
  });

  if (result.count === 0) {
    throw new EventServiceError("NOT_FOUND", "Event not found.");
  }
}

export async function addSetListToEvent(input: {
  ownerId: string;
  eventId: string;
  setListId: string;
}): Promise<void> {
  const ownerId = requireId(input.ownerId, "ownerId");
  const eventId = requireId(input.eventId, "eventId");
  const setListId = requireId(input.setListId, "setListId");

  await runSerializableTransaction((transaction) =>
    linkSetList(transaction, ownerId, eventId, setListId, false),
  );
}

async function linkSetList(
  transaction: Prisma.TransactionClient,
  ownerId: string,
  eventId: string,
  setListId: string,
  allowExisting: boolean,
): Promise<void> {
  const [event, setList, existingSetList, setListCount, lastSetList] =
    await Promise.all([
      transaction.event.findFirst({
        where: { id: eventId, ownerId },
        select: { id: true },
      }),
      transaction.setList.findFirst({
        where: { id: setListId, ownerId },
        select: { id: true },
      }),
      transaction.eventSetList.findFirst({
        where: { eventId, setListId },
        select: { id: true },
      }),
      transaction.eventSetList.count({ where: { eventId } }),
      transaction.eventSetList.findFirst({
        where: { eventId },
        orderBy: [{ orderNumber: "desc" }, { id: "desc" }],
        select: { orderNumber: true },
      }),
    ]);

  if (!event) {
    throw new EventServiceError("NOT_FOUND", "Event not found.");
  }

  if (!setList) {
    throw new EventServiceError("NOT_FOUND", "Playlist not found.");
  }

  if (existingSetList) {
    if (allowExisting) return;
    throw new EventServiceError(
      "CONFLICT",
      "This playlist is already on the event.",
    );
  }

  if (setListCount >= MAX_EVENT_SETLISTS) {
    throw new EventServiceError(
      "INVALID_INPUT",
      `An event can contain up to ${MAX_EVENT_SETLISTS} playlists.`,
    );
  }

  await transaction.eventSetList.create({
    data: {
      eventId,
      setListId,
      orderNumber: (lastSetList?.orderNumber ?? 0) + 1,
    },
  });
}

export async function removeSetListFromEvent(input: {
  ownerId: string;
  eventId: string;
  eventSetListId: string;
}): Promise<void> {
  const result = await prisma.eventSetList.deleteMany({
    where: {
      id: requireId(input.eventSetListId, "eventSetListId"),
      eventId: requireId(input.eventId, "eventId"),
      event: {
        ownerId: requireId(input.ownerId, "ownerId"),
      },
    },
  });

  if (result.count === 0) {
    throw new EventServiceError("NOT_FOUND", "Event playlist not found.");
  }
}

export async function reorderEventSetLists(input: {
  ownerId: string;
  eventId: string;
  eventSetListIds: string[];
}): Promise<void> {
  const ownerId = requireId(input.ownerId, "ownerId");
  const eventId = requireId(input.eventId, "eventId");
  const eventSetListIds = requireUniqueIds(input.eventSetListIds);

  await runSerializableTransaction(async (transaction) => {
    const event = await transaction.event.findFirst({
      where: { id: eventId, ownerId },
      select: {
        eventSetLists: {
          orderBy: [{ orderNumber: "asc" }, { id: "asc" }],
          select: { id: true },
        },
      },
    });

    if (!event) {
      throw new EventServiceError("NOT_FOUND", "Event not found.");
    }

    const currentIds = event.eventSetLists.map((setList) => setList.id);
    const currentIdSet = new Set(currentIds);
    const hasExactSetLists =
      currentIds.length === eventSetListIds.length &&
      eventSetListIds.every((id) => currentIdSet.has(id));

    if (!hasExactSetLists) {
      throw new EventServiceError(
        "CONFLICT",
        "The event changed. Refresh and try arranging it again.",
      );
    }

    if (currentIds.every((id, index) => id === eventSetListIds[index])) {
      return;
    }

    await transaction.eventSetList.updateMany({
      where: { eventId },
      data: { orderNumber: { multiply: -1 } },
    });
    await Promise.all(
      eventSetListIds.map((id, index) =>
        transaction.eventSetList.update({
          where: { id },
          data: { orderNumber: index + 1 },
        }),
      ),
    );
    await transaction.event.update({
      where: { id: eventId },
      data: { updatedAt: new Date() },
    });
  });
}

export async function assignGroupToEventSetList(input: {
  ownerId: string;
  eventId: string;
  eventSetListId: string;
  groupId: string | null;
}): Promise<void> {
  const ownerId = requireId(input.ownerId, "ownerId");
  const eventId = requireId(input.eventId, "eventId");
  const eventSetListId = requireId(input.eventSetListId, "eventSetListId");
  const groupId =
    input.groupId === null ? null : requireId(input.groupId, "groupId");

  await runSerializableTransaction(async (transaction) => {
    const eventSetList = await transaction.eventSetList.findFirst({
      where: {
        id: eventSetListId,
        eventId,
        event: { ownerId },
      },
      select: {
        setListId: true,
      },
    });

    if (!eventSetList) {
      throw new EventServiceError("NOT_FOUND", "Event playlist not found.");
    }

    await transaction.eventGroupSetList.deleteMany({
      where: {
        eventId,
        setListId: eventSetList.setListId,
      },
    });

    if (!groupId) {
      await transaction.event.update({
        where: { id: eventId },
        data: { updatedAt: new Date() },
      });
      return;
    }

    await assignBand(transaction, ownerId, eventId, eventSetList.setListId, groupId);
  });
}

async function assignBand(
  transaction: Prisma.TransactionClient,
  ownerId: string,
  eventId: string,
  setListId: string,
  groupId: string,
): Promise<void> {
  const membership = await transaction.groupMembership.findUnique({
    where: {
      groupId_userId: {
        groupId,
        userId: ownerId,
      },
    },
    select: { status: true },
  });

  if (membership?.status !== GroupMembershipStatus.ACCEPTED) {
    throw new EventServiceError(
      "FORBIDDEN",
      "You do not have access to this band.",
    );
  }

  const existingEventGroup = await transaction.eventGroups.findUnique({
    where: {
      eventId_groupId: {
        eventId,
        groupId,
      },
    },
    select: { id: true },
  });

  if (!existingEventGroup) {
    const lastGroup = await transaction.eventGroups.findFirst({
      where: { eventId },
      orderBy: [{ orderNumber: "desc" }, { id: "desc" }],
      select: { orderNumber: true },
    });

    await transaction.eventGroups.create({
      data: {
        eventId,
        groupId,
        orderNumber: (lastGroup?.orderNumber ?? 0) + 1,
      },
    });
  }

  await transaction.eventGroupSetList.create({
    data: {
      eventId,
      groupId,
      setListId,
    },
  });

  await transaction.event.update({
    where: { id: eventId },
    data: { updatedAt: new Date() },
  });
}

export async function getSharingOptions(userId: string) {
  const ownerId = requireId(userId, "ownerId");
  const [memberships, events] = await Promise.all([
    prisma.groupMembership.findMany({
      where: { userId: ownerId, status: GroupMembershipStatus.ACCEPTED },
      select: { group: { select: { id: true, name: true } } },
      orderBy: { group: { name: "asc" } },
    }),
    prisma.event.findMany({
      where: { ownerId, startDate: { gte: new Date(Date.now() - 86_400_000) } },
      orderBy: { startDate: "asc" },
      take: 100,
      select: { id: true, title: true, startDate: true, place: true, timezone: true },
    }),
  ]);
  return { userId: ownerId, bands: memberships.map(({ group }) => group), events };
}

export async function getSharingLinks(userId: string, setListIds: string[]) {
  const ownerId = requireId(userId, "ownerId");
  if (!setListIds.length) return [];
  return prisma.eventSetList.findMany({
    where: { setListId: { in: setListIds }, event: { ownerId }, setList: { ownerId } },
    select: {
      id: true,
      setListId: true,
      event: { select: { id: true, title: true, startDate: true, place: true, timezone: true } },
      eventGroupSetLists: { select: { id: true, group: { select: { id: true, name: true } } } },
    },
    orderBy: { event: { startDate: "desc" } },
  });
}

export async function stopSetListSharing(ownerId: string, setListId: string, assignmentId: string): Promise<void> {
  const result = await prisma.eventGroupSetList.deleteMany({
    where: { id: assignmentId, setListId, event: { ownerId }, setList: { ownerId } },
  });
  if (!result.count) throw new EventServiceError("NOT_FOUND", "This assignment no longer exists.");
}

export async function shareSetList(
  ownerId: string,
  source: { setListId: string } | { title: string; description: string },
  groupId: string,
  target: { eventId: string } | { title: string; startDate: Date; place: string; timezone: string },
): Promise<{ setListId: string; eventId: string }> {
  return runSerializableTransaction(async (transaction) => {
    const setListId = "setListId" in source
      ? requireId(source.setListId, "setListId")
      : (await createSetList({ ...source, ownerId }, transaction)).id;
    const eventId = "eventId" in target
      ? requireId(target.eventId, "eventId")
      : (await createEventInTransaction(transaction, { ...target, ownerId, groupId })).id;

    await linkSetList(transaction, ownerId, eventId, setListId, true);
    const existing = await transaction.eventGroupSetList.findFirst({
      where: { eventId, setListId },
      select: { groupId: true },
    });
    if (existing && existing.groupId !== groupId) {
      throw new EventServiceError("CONFLICT", "This event already has a band for this setlist. Manage its sharing first.");
    }
    if (!existing) await assignBand(transaction, ownerId, eventId, setListId, groupId);
    return { setListId, eventId };
  });
}

function requireId(value: unknown, field: string): string {
  return requireText(value, field, 255);
}

function requireText(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== "string") {
    throw new EventServiceError("INVALID_INPUT", `${field} is required.`);
  }

  const normalizedValue = value.trim();

  if (!normalizedValue || normalizedValue.length > maxLength) {
    throw new EventServiceError(
      "INVALID_INPUT",
      `${field} must be between 1 and ${maxLength} characters.`,
    );
  }

  return normalizedValue;
}

function requireUniqueIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > MAX_EVENT_SETLISTS) {
    throw new EventServiceError("INVALID_INPUT", "Playlist order is invalid.");
  }

  const ids = value.map((id) => requireId(id, "eventSetListId"));

  if (new Set(ids).size !== ids.length) {
    throw new EventServiceError("INVALID_INPUT", "Playlist order is invalid.");
  }

  return ids;
}

function optionalText(
  value: string | null | undefined,
  field: string,
  maxLength: number,
): string | null {
  if (value == null) {
    return null;
  }

  if (typeof value !== "string") {
    throw new EventServiceError("INVALID_INPUT", `${field} is invalid.`);
  }

  const normalizedValue = value.trim();

  if (!normalizedValue) {
    return null;
  }

  if (normalizedValue.length > maxLength) {
    throw new EventServiceError(
      "INVALID_INPUT",
      `${field} must be ${maxLength} characters or less.`,
    );
  }

  return normalizedValue;
}

function requireDate(value: Date, field: string): Date {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new EventServiceError("INVALID_INPUT", `${field} is invalid.`);
  }

  return value;
}

function optionalDate(
  value: Date | null | undefined,
  field: string,
): Date | null {
  if (value == null) {
    return null;
  }

  return requireDate(value, field);
}

function optionalCoordinate(
  value: number | null | undefined,
  field: string,
  min: number,
  max: number,
): number | null {
  if (value == null) {
    return null;
  }

  if (!Number.isFinite(value) || value < min || value > max) {
    throw new EventServiceError("INVALID_INPUT", `${field} is invalid.`);
  }

  return value;
}

async function runSerializableTransaction<T>(
  callback: (transaction: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await prisma.$transaction(callback, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error: unknown) {
      if (!hasErrorCode(error, "P2034") || attempt === maxAttempts) {
        throw error;
      }
    }
  }

  throw new Error("Serializable transaction retry limit was reached.");
}

function hasErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

export const EventService = {
  addSetListToEvent,
  assignGroupToEventSetList,
  canLeadStage,
  createEvent,
  deleteEvent,
  getEventDetailForOwner,
  getEventDetailForUser,
  getEventForOwner,
  getStageAccessForUser,
  getStagePlaylistForUser,
  listEventsForUser,
  removeSetListFromEvent,
  reorderEventSetLists,
  updateEventDetails,
};
