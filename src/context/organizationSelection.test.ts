import assert from "node:assert/strict";

// @ts-expect-error This standalone Node test imports the TypeScript module directly.
import { organizationsToUse, savedOrganization } from "./organizationSelection.ts";

const shop = { id: 7, name: "Baraka" };
const other = { id: 9, name: "Ikkinchi" };

// An empty server answer keeps the shops the sign-in listed.
assert.deepEqual(organizationsToUse([], [shop]), [shop]);
// A real answer always wins, also a shorter one (a shop was left).
assert.deepEqual(organizationsToUse([other], [shop, other]), [other]);
// No shops anywhere: none, so a new user still creates one.
assert.deepEqual(organizationsToUse([], []), []);
assert.deepEqual(organizationsToUse([], undefined), []);

assert.equal(savedOrganization({ organizationId: 7, organizations: [shop, other] }), shop);
assert.equal(savedOrganization({ organizationId: 8, organizations: [shop] }), null);
assert.equal(savedOrganization({ organizationId: null, organizations: [shop] }), null);
assert.equal(savedOrganization(null), null);

console.log("organization selection fallbacks passed");
