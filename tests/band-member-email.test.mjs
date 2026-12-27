import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const enums = {
  GroupRole: { OWNER: "OWNER", MODERATOR: "MODERATOR", MEMBER: "MEMBER" },
  GroupMembershipStatus: { ACCEPTED: "ACCEPTED", PENDING: "PENDING" },
  UserRole: { ADMIN: "ADMIN", USER: "USER" },
};
function load(path, dependencies = {}) {
  const code = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", code)(name => {
    if (name === "server-only") return {};
    if (name === "@/generated/prisma/client" || name === "@/generated/prisma/enums") return enums;
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    throw new Error(`Unhandled ${name}`);
  }, mod, mod.exports);
  return mod.exports;
}

function fixture({ requesterRole = "MEMBER", appRole = "USER", requesterStatus = "ACCEPTED", targetStatus = "ACCEPTED", sameBand = true, targetInBand = true } = {}) {
  let calls = [];
  const membership = { userId: "requester", role: requesterRole, status: requesterStatus, appRole };
  function matchesRequester(where) {
    assert.equal(where.userId, "requester");
    assert.equal(where.status, "ACCEPTED");
    assert.deepEqual(where.OR[0].role.in.sort(), ["MODERATOR", "OWNER"]);
    assert.equal(where.OR[1].user.role, "ADMIN");
    return sameBand && membership.status === where.status && (where.OR[0].role.in.includes(membership.role) || membership.appRole === where.OR[1].user.role);
  }
  const service = load("src/services/band-member-email-service.ts", {
    "@/lib/groups/permissions": load("src/lib/groups/permissions.ts"),
    "@/lib/prisma": { groupMembership: { findFirst: async query => {
      calls.push(query);
      const { where, select } = query;
      assert.equal(where.groupId, "band");
      if (select.userId) return matchesRequester(where) ? { userId: "requester" } : null;
      assert.deepEqual(select, { user: { select: { email: true } } });
      assert.equal(where.userId, "target");
      assert.equal(where.status, "ACCEPTED");
      return matchesRequester(where.group.memberships.some) && targetInBand && targetStatus === "ACCEPTED" ? { user: { email: "fixture@example.com" } } : null;
    }}},
  });
  return { service, calls };
}
test("email reveal allows current accepted owner/moderator/admin only within their band", async () => {
  for (const [opts, allowed] of [
    [{ requesterRole: "OWNER" }, true], [{ requesterRole: "MODERATOR" }, true],
    [{ appRole: "ADMIN" }, true], [{}, false],
    [{ appRole: "ADMIN", sameBand: false }, false],
    [{ requesterRole: "OWNER", requesterStatus: "PENDING" }, false],
    [{ appRole: "ADMIN", requesterStatus: "PENDING" }, false],
  ]) {
    const { service } = fixture(opts);
    assert.equal(await service.canRevealBandMemberEmail("requester", "band"), allowed);
    assert.equal(await service.revealBandMemberEmail("requester", "band", "target"), allowed ? "fixture@example.com" : null);
  }
});
test("authorized requester cannot reveal pending or other-band target emails", async () => {
  for (const opts of [{ targetStatus: "PENDING" }, { targetInBand: false }]) {
    const { service } = fixture({ requesterRole: "OWNER", ...opts });
    assert.equal(await service.revealBandMemberEmail("requester", "band", "target"), null);
  }
});
