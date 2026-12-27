import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const enums = {
  GroupMembershipStatus: { ACCEPTED: "ACCEPTED", PENDING: "PENDING" },
  UserRole: { ADMIN: "ADMIN", USER: "USER" },
  VisibilityStatus: { PRIVATE: "PRIVATE", PUBLIC: "PUBLIC", SETLIST_ONLY: "SETLIST_ONLY" },
  PublicityStatus: { PRIVATE: "PRIVATE", PENDING: "PENDING", APPROVED: "APPROVED", REJECTED: "REJECTED" },
  Prisma: { TransactionIsolationLevel: { Serializable: "Serializable" } },
};

function loadSource(path, dependencies = {}) {
  const source = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const result = { exports: {} };
  const load = name => {
    if (name === "server-only") return {};
    if (name === "@/generated/prisma/client") return enums;
    if (name === "@/services/track-media-service") return { trackMediaSelect: {} };
    if (name === "@/lib/setlists/setlist-track-settings") return { parseSetListTrackArrangement: () => null, parseSetListTrackTranspose: () => 0 };
    if (name === "@/lib/chords/song-sections") return {};
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    if (name.startsWith("@/")) throw new Error(`Missing test dependency: ${name}`);
    return require(name);
  };
  new Function("require", "module", "exports", outputText)(load, result, result.exports);
  return result.exports;
}

function matches(record, where) {
  if (!record) return false;
  return Object.entries(where).every(([field, value]) => {
    if (field === "OR") return value.some(item => matches(record, item));
    if (field === "AND") return value.every(item => matches(record, item));
    const actual = record[field];
    if (value && typeof value === "object") {
      if ("not" in value) return actual !== value.not;
      if ("isNot" in value) return actual !== value.isNot;
      if ("some" in value) return Array.isArray(actual) && actual.some(row => matches(row, value.some));
      return matches(actual, value);
    }
    return actual === value;
  });
}

const pending = { id: "chart", ownerId: "owner", visibilityStatus: "PRIVATE", publicityStatus: "PENDING", annotation: { lyricsAndChords: "test" } };
const approved = { ...pending, visibilityStatus: "PUBLIC", publicityStatus: "APPROVED" };
const foreignPending = { ...pending, ownerId: "foreign" };

function trackService(record) {
  return loadSource("src/services/track-service.ts", {
    "@/lib/prisma": { track: { findFirst: async ({ where }) => matches(record, where) ? record : null } },
    "@/lib/music/track-options": loadSource("src/lib/music/track-options.ts"),
    "@/services/chart-review-email-service": {},
  });
}

test("pending owner can open personal chart; outsiders and guests cannot until public approval", async () => {
  const service = trackService(pending);
  assert.equal(await service.getViewableAnnotationTrack("chart", "owner"), pending);
  assert.equal(await service.getViewableAnnotationTrack("chart", "stranger"), null);
  assert.equal(await service.getViewableAnnotationTrack("chart", null), null);
  assert.equal(await trackService(approved).getViewableAnnotationTrack("chart", "stranger"), approved);
  assert.equal(await trackService({ ...pending, visibilityStatus: "PUBLIC" }).getViewableAnnotationTrack("chart", "stranger"), null);
  assert.equal(await trackService({ ...approved, visibilityStatus: "PRIVATE" }).getViewableAnnotationTrack("chart", "stranger"), null);
});

function setlistService(prisma) {
  return loadSource("src/services/setlist-service.ts", { "@/lib/prisma": prisma });
}

test("pending owned chart can be added, but foreign pending cannot; approved public is allowed", async () => {
  for (const [record, allowed] of [[pending, true], [foreignPending, false], [approved, true], [{ ...pending, visibilityStatus: "SETLIST_ONLY" }, false]]) {
    const added = [];
    const tx = {
      setList: { findFirst: async ({ where }) => matches({ id: "set", ownerId: "owner" }, where) ? { id: "set" } : null },
      track: { findFirst: async ({ where }) => matches(record, where) ? { id: record.id } : null },
      setListTrack: { findFirst: async () => null, count: async () => 0, create: async input => added.push(input.data) },
    };
    const service = setlistService({ $transaction: async callback => callback(tx) });
    const input = { ownerId: "owner", setListId: "set", trackId: "chart" };
    if (allowed) await service.addTrackToSetList(input);
    else await assert.rejects(service.addTrackToSetList(input), { code: "FORBIDDEN" });
    assert.equal(added.length, allowed ? 1 : 0);
  }
});

test("accepted assigned band member sees owner's pending chart; pending invite and missing membership (including rejection/removal) cannot", async () => {
  for (const [member, record, allowed] of [["ACCEPTED", pending, true], ["PENDING", pending, false], [null, pending, false], ["ACCEPTED", foreignPending, false], ["ACCEPTED", approved, true]]) {
    const returned = { id: "entry", track: record, setList: { ownerId: "owner", eventGroupSetLists: [{ id: "assignment", group: { memberships: member ? [{ userId: "viewer", status: member }] : [] } }] } };
    const service = setlistService({ setListTrack: { findFirst: async ({ where }) => matches(returned, where) ? returned : null } });
    assert.equal(await service.getBandSetListTrackForUser("viewer", "assignment", "entry"), allowed ? returned : null);
  }
});

function eventService(prisma) {
  return loadSource("src/services/event-service.ts", {
    "@/lib/prisma": prisma,
    "@/lib/music/event-wall-time": {},
    "@/services/notification-service": {},
  });
}

test("stage chart policy exposes owner's pending in assigned set only, not foreign pending", () => {
  const service = eventService({});
  assert.equal(service.canViewStageTrack("owner", pending), true);
  assert.equal(service.canViewStageTrack("owner", foreignPending), false);
  assert.equal(service.canViewStageTrack("owner", { ...approved, ownerId: "foreign" }), true);
});

test("only accepted memberships can assign a band to an owned event playlist", async () => {
  for (const membership of [{ groupId: "band", status: "ACCEPTED" }, { groupId: "band", status: "PENDING" }, null]) {
    const assigned = [];
    const tx = {
      eventSetList: { findFirst: async ({ where }) => {
        assert.equal(where.event.ownerId, "owner");
        return { setListId: "set" };
      } },
      eventGroupSetList: { deleteMany: async () => {}, create: async input => assigned.push(input.data) },
      groupMembership: { findUnique: async ({ select }) => { assert.equal(select.status, true); return membership; } },
      eventGroups: { findUnique: async () => ({ id: "group" }) },
      event: { update: async () => {} },
    };
    const service = eventService({ $transaction: async callback => callback(tx) });
    const input = { ownerId: "owner", eventId: "event", eventSetListId: "playlist", groupId: "band" };
    if (membership?.status === "ACCEPTED") await service.assignGroupToEventSetList(input);
    else await assert.rejects(service.assignGroupToEventSetList(input), { code: "FORBIDDEN" });
    assert.equal(assigned.length, membership?.status === "ACCEPTED" ? 1 : 0);
  }
});


test("offline playlist preserves track scope and omits private notes for accepted band members", async () => {
  for (const status of ["ACCEPTED", "PENDING", null]) {
    const set = {
      id: "set", ownerId: "owner", title: "Rehearsal", updatedAt: new Date(),
      tracks: [{ id: "owned" }, { id: "foreign" }],
      eventGroupSetLists: [{ id: "assignment", group: { memberships: status ? [{ userId: "member", status }] : [] } }],
    };
    const entries = [
      { id: "owned", setListId: "set", setList: set, track: { ...pending, annotation: { lyricsAndChords: "chart", notes: "private" } } },
      { id: "foreign", setListId: "set", setList: set, track: foreignPending },
    ];
    const prisma = {
      setList: { findFirst: async ({ where }) => matches(set, where) ? set : null },
      setListTrack: { findMany: async ({ where }) => entries.filter(entry => matches(entry, where)) },
    };
    const service = loadSource("src/services/offline-service.ts", { "@/lib/prisma": prisma });
    const result = await service.getOfflineSetList("member", { kind: "band", id: "assignment" });
    if (status === "ACCEPTED") {
      assert.equal(result.songs[0].chart.lyricsAndChords, "chart");
      assert.equal(result.songs[0].chart.notes, "");
      assert.equal(result.songs[1].chart, null);
    } else assert.equal(result, null);
  }
});
