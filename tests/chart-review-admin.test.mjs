import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const enums = {
  UserRole: { ADMIN: "ADMIN", USER: "USER" },
  VisibilityStatus: { PRIVATE: "PRIVATE", PUBLIC: "PUBLIC", SETLIST_ONLY: "SETLIST_ONLY" },
  PublicityStatus: { PRIVATE: "PRIVATE", PENDING: "PENDING", APPROVED: "APPROVED", REJECTED: "REJECTED" },
  TrackAnnotationType: { CHORDS: "CHORDS" },
  Prisma: { AnyNull: "ANY_NULL", QueryMode: { insensitive: "insensitive" }, PrismaClientKnownRequestError: class extends Error {} },
};
function load(path, deps = {}) {
  const code = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", code)(name => {
    if (name === "server-only") return {};
    if (name === "@/generated/prisma/client") return enums;
    if (Object.hasOwn(deps, name)) return deps[name];
    if (name.startsWith("@/")) throw new Error(`Unhandled ${name}`);
    return require(name);
  }, mod, mod.exports);
  return mod.exports;
}
function roleFixture({ owner = true, targetVerified = true, role = "USER", count = 1 } = {}) {
  const writes = [];
  const actor = { id: "owner", email: "owner@example.com", emailVerified: true, role: "ADMIN" };
  const target = { id: "target", name: "Test User", email: "target@example.com", emailVerified: targetVerified, role };
  const client = { betterAuthUser: {
    findUnique: async ({ where }) => where.id === "owner" ? actor : where.id === "target" ? target : null,
    updateMany: async input => { writes.push(input); return { count }; },
  }};
  const service = load("src/services/admin-management-service.ts", {
    "@/lib/prisma": { ...client, $transaction: async fn => fn(client) },
    "@/services/track-service": { isTrackSuperAdmin: async (id, tx) => { assert.equal(tx, client); return owner && id === "owner"; }},
  });
  return { ...service, writes };
}
test("only the verified owner can grant or revoke roles; self removal is denied", async () => {
  const f = roleFixture({ owner: false });
  await assert.rejects(f.changeAdminRole("ordinary-admin", "target", "target@example.com", "USER", "ADMIN"), { code: "FORBIDDEN" });
  assert.equal(f.writes.length, 0);
  const g = roleFixture();
  await assert.rejects(g.changeAdminRole("owner", "owner", "owner@example.com", "ADMIN", "USER"), { code: "FORBIDDEN" });
  assert.equal(g.writes.length, 0);
  await assert.rejects(g.changeAdminRole("owner", "target", "target@example.com", "USER", "OWNER"), { code: "FORBIDDEN" });
});
test("grant verified exact target; revoke even if target email was later unverified", async () => {
  const f = roleFixture();
  await f.changeAdminRole("owner", "target", "target@example.com", "USER", "ADMIN");
  assert.deepEqual(f.writes[0], { where: { id: "target", email: "target@example.com", role: "USER", emailVerified: true }, data: { role: "ADMIN" } });
  const g = roleFixture({ targetVerified: false });
  await assert.rejects(g.changeAdminRole("owner", "target", "target@example.com", "USER", "ADMIN"), { code: "FORBIDDEN" });
  assert.equal(g.writes.length, 0);
  const h = roleFixture({ targetVerified: false, role: "ADMIN" });
  await h.changeAdminRole("owner", "target", "target@example.com", "ADMIN", "USER");
  assert.equal(h.writes[0].data.role, "USER");
});
test("stale target role or email cannot change another account", async () => {
  const f = roleFixture();
  await assert.rejects(f.changeAdminRole("owner", "target", "wrong@example.com", "USER", "ADMIN"), { code: "CONFLICT" });
  await assert.rejects(f.changeAdminRole("owner", "target", "target@example.com", "ADMIN", "USER"), { code: "CONFLICT" });
  assert.equal(f.writes.length, 0);
  await assert.rejects(roleFixture({ count: 0 }).changeAdminRole("owner", "target", "target@example.com", "USER", "ADMIN"), { code: "CONFLICT" });
});
test("ordinary owner only receives their own approval notices; admins additionally receive pending queue", async () => {
  for (const role of ["USER", "ADMIN"]) {
    const queries = [];
    const service = load("src/services/chart-review-notification-service.ts", {
      "@/lib/prisma": {
        betterAuthUser: { findUnique: async ({ where }) => { assert.equal(where.id, "viewer"); return { role }; } },
        track: { findMany: async (query) => {
          queries.push(query);
          if (query.where.publicityStatus === "PENDING") {
            assert.equal(role, "ADMIN");
            assert.equal(query.where.visibilityStatus, "PRIVATE");
            assert.deepEqual(query.where.annotation, { isNot: null });
            return [{ id: "pending", owner: { name: "Member" }, title: "Demo chart", updatedAt: new Date() }];
          }
          assert.equal(query.where.ownerId, "viewer");
          assert.equal(query.where.visibilityStatus, "PUBLIC");
          assert.equal(query.where.publicityStatus, "APPROVED");
          assert.deepEqual(query.where.OR[0], { metadata: { path: ["chartApproval", "dismissed"], equals: false } });
          assert.deepEqual(query.select, { id: true, title: true, updatedAt: true });
          return [{ id: "approved", title: "Own chart", updatedAt: new Date() }];
        }},
      },
    });
    const items = await service.listChartReviewBellItems("viewer");
    assert.equal(queries.length, role === "ADMIN" ? 2 : 1);
    assert.equal(items.length, queries.length);
    assert.ok(items.every(item => item.isRead === false && !("lyricsAndChords" in item)));
    assert.ok(items.some(item => item.href === "/annotation/submissions?queue=approved"));
    assert.equal(items.some(item => item.href.startsWith("/admin/")), role === "ADMIN");
  }
});
test("unknown viewer cannot query chart notices", async () => {
  const service = load("src/services/chart-review-notification-service.ts", {
    "@/lib/prisma": { betterAuthUser: { findUnique: async () => null } },
  });
  assert.deepEqual(await service.listChartReviewBellItems("unknown"), []);
});
const revision = new Date("2026-12-26T12:00:00.000Z");
const input = { userId: "reviewer", trackId: "chart", trackUpdatedAt: revision, annotationUpdatedAt: revision };
function reviewFixture({ role = "ADMIN", annotationCount = 1, pending = true } = {}) {
  const calls = [];
  const tx = {
    betterAuthUser: { findUnique: async ({ where }) => { assert.equal(where.id, "reviewer"); return { role }; } },
    track: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: "chart", updatedAt: revision, visibilityStatus: "PRIVATE", publicityStatus: "PENDING", annotation: { isNot: null } });
        return pending ? { title: "Chart", artistName: "Artist", metadata: {} } : null;
      },
      update: async query => { calls.push(["track", query]); return { id: "chart" }; },
    },
    trackAnnotation: { updateMany: async query => { calls.push(["annotation", query]); return { count: annotationCount }; }},
    artist: { findFirst: async () => ({ id: "artist" }) },
  };
  const service = load("src/services/track-service.ts", {
    "@/lib/prisma": { $transaction: async fn => fn(tx) },
    "@/lib/music/track-options": load("src/lib/music/track-options.ts"),
    "@/services/chart-review-email-service": {},
  });
  return { service, calls };
}
test("admin draft edit updates chart and revision only, never publication or notification metadata", async () => {
  const { service, calls } = reviewFixture();
  const result = await service.reviewSubmittedTrack({ ...input, decision: { kind: "save", lyricsAndChords: "[C]Test" } });
  assert.equal(result.reviewId, null);
  assert.deepEqual(calls[0][1].data, { lyricsAndChords: "[C]Test" });
  assert.deepEqual(calls[0][1].where, { trackId: "chart", updatedAt: revision });
  assert.deepEqual(Object.keys(calls[1][1].data), ["updatedAt"]);
});
test("ordinary user or stale revision cannot save an admin draft", async () => {
  for (const [options, code] of [[{ role: "USER" }, "FORBIDDEN"], [{ pending: false }, "CONFLICT"], [{ annotationCount: 0 }, "CONFLICT"]]) {
    const { service, calls } = reviewFixture(options);
    await assert.rejects(service.reviewSubmittedTrack({ ...input, decision: { kind: "save", lyricsAndChords: "[C]Test" } }), { code });
    assert.equal(calls.some(entry => entry[0] === "track"), false);
  }
});
test("approve creates owner-visible approval notice with matching email ID", async () => {
  const { service, calls } = reviewFixture();
  const result = await service.reviewSubmittedTrack({ ...input, decision: { kind: "approve" } });
  const data = calls[1][1].data;
  assert.equal(data.visibilityStatus, "PUBLIC");
  assert.equal(data.publicityStatus, "APPROVED");
  assert.deepEqual(data.metadata.chartApproval, { id: result.reviewId, dismissed: false });
});
test("submission email targets verified admin recipients and approval email only current verified owner", async () => {
  const sent = [];
  let current = { title: "Chart", metadata: { chartApproval: { id: "review-id", dismissed: false } }, owner: { id: "uploader", email: "uploader@example.com", emailVerified: true } };
  const service = load("src/services/track-service.ts", {
    "@/lib/prisma": {
      track: { findFirst: async ({ where }) => {
        if (where.publicityStatus === "PENDING") {
          assert.equal(where.ownerId, "uploader");
          assert.equal(where.visibilityStatus, "PRIVATE");
        } else assert.equal(where.publicityStatus, "APPROVED");
        return current;
      }},
      betterAuthUser: {
        findUnique: async ({ where }) => ({ role: where.id === "reviewer" ? "ADMIN" : "USER" }),
        findMany: async ({ where }) => {
          assert.deepEqual(where, { role: "ADMIN", emailVerified: true, id: { not: "uploader" } });
          return [{ id: "reviewer", email: "reviewer@example.com" }];
        },
      },
    },
    "@/lib/music/track-options": load("src/lib/music/track-options.ts"),
    "@/services/chart-review-email-service": { sendChartWorkflowEmail: async args => { sent.push(args); return "sent"; } },
  });
  await service.deliverChartSubmissionEmails("uploader", "chart", "submission-id");
  assert.deepEqual(sent.map(s => [s.kind, s.recipientId]), [["submitted", "reviewer"]]);
  assert.equal(await service.deliverChartApprovalEmail("stranger", "chart", "review-id"), "failed");
  assert.equal(await service.deliverChartApprovalEmail("reviewer", "chart", "stale"), "failed");
  assert.equal(await service.deliverChartApprovalEmail("reviewer", "chart", "review-id"), "sent");
  assert.deepEqual(sent.map(s => [s.kind, s.recipientId]), [["submitted", "reviewer"], ["approved", "uploader"]]);
  current = { ...current, owner: { ...current.owner, emailVerified: false } };
  assert.equal(await service.deliverChartApprovalEmail("reviewer", "chart", "review-id"), "failed");
  assert.equal(sent.length, 2);
});

test("manual submission creates one alert transition, duplicate or unauthorized submit does not", async () => {
  let status = "PRIVATE";
  const service = load("src/services/track-service.ts", {
    "@/lib/prisma": { track: {
      updateMany: async ({ where, data }) => {
        if (where.ownerId !== "owner" || !where.publicityStatus.in.includes(status)) return { count: 0 };
        assert.equal(where.visibilityStatus, "PRIVATE");
        status = data.publicityStatus;
        return { count: 1 };
      },
      findUnique: async () => ({ id: "chart", publicityStatus: status }),
    }},
    "@/lib/music/track-options": load("src/lib/music/track-options.ts"),
    "@/services/chart-review-email-service": {},
  });
  await assert.rejects(service.submitTrackForPublicReview("stranger", "chart"), { code: "INVALID_INPUT" });
  const submitted = await service.submitTrackForPublicReview("owner", "chart");
  assert.equal(submitted.publicityStatus, "PENDING");
  assert.match(submitted.submissionId, /^[0-9a-f-]{36}$/);
  await assert.rejects(service.submitTrackForPublicReview("owner", "chart"), { code: "INVALID_INPUT" });
});
test("approved user annotation edit returns one new submission alert ID; subsequent pending edit does not", async () => {
  let record = { id: "chart", visibilityStatus: "PUBLIC", publicityStatus: "APPROVED", owner: { role: "USER" }, copyForEntry: null };
  const tx = {
    track: {
      findFirst: async () => record,
      findUnique: async () => record,
      updateMany: async ({ where, data }) => {
        if (record.publicityStatus !== where.publicityStatus || record.visibilityStatus !== where.visibilityStatus) return { count: 0 };
        record = { ...record, ...data };
        return { count: 1 };
      },
    },
    trackAnnotation: { upsert: async () => ({ id: "annotation" }) },
  };
  const service = load("src/services/track-service.ts", {
    "@/lib/prisma": { $transaction: async fn => fn(tx) },
    "@/lib/music/track-options": load("src/lib/music/track-options.ts"),
    "@/services/chart-review-email-service": {},
  });
  const payload = { ownerId: "owner", trackId: "chart", lyricsAndChords: "[C]Test", notes: "" };
  const first = await service.saveTrackAnnotation(payload);
  assert.equal(first.visibilityStatus, "PRIVATE");
  assert.equal(first.publicityStatus, "PENDING");
  assert.ok(first.submissionId);
  assert.equal((await service.saveTrackAnnotation(payload)).submissionId, null);
});
test("bell action derives account from verified session and never accepts a target user", async () => {
  for (const userId of [null, "current-user"]) {
    const called = [];
    const service = load("src/actions/chart-review-notification-actions.ts", {
      "next/headers": { headers: async () => ({}) },
      "@/lib/auth": { auth: { api: { getSession: async () => userId ? { user: { id: userId } } : null } } },
      "@/services/chart-review-notification-service": { listChartReviewBellItems: async id => { called.push(id); return [{ id: "notice" }]; } },
    });
    const result = await service.listMyChartReviewNotifications("other-user");
    assert.deepEqual(called, userId ? [userId] : []);
    assert.deepEqual(result, userId ? [{ id: "notice" }] : []);
  }
});
