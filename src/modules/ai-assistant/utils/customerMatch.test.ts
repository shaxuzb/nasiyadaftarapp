// @ts-expect-error This standalone Node test imports the TypeScript module directly.
import { findCustomers, nameTokens, normalizeName, resolveCustomer, scoreName } from "./customerMatch.ts";

function assert(value: boolean, message: string): void {
  if (!value) throw new Error(message);
}

const customers = [
  { id: 1, fullName: "Shahzod aka", phone: "+998901234567" },
  { id: 2, fullName: "Dilnoza opa", phone: "+998935551234" },
  { id: 3, fullName: "Akmal Tursunov", phone: "+998977008899" },
  { id: 4, fullName: "Шахзод Тошматов", phone: "+998914042218" },
  { id: 5, fullName: "G‘ayrat O‘ktamov", phone: "" },
];

assert(normalizeName("Шахзод") === normalizeName("Shaxzod"), "Cyrillic and Latin spell the same");
assert(normalizeName("Shaxzod") === normalizeName("Shahzod"), "x and h are the same");
assert(normalizeName("O‘ktam") === normalizeName("O'ktam"), "Every o-apostrophe is the same");
assert(normalizeName("Qodir") === normalizeName("Kodir"), "q and k are the same");

assert(nameTokens("Shaxzod akaga", { query: true }).join(" ") === "shahzod", "Forms of address and case endings are dropped");
assert(nameTokens("Dilnoza opaning", { query: true }).join(" ") === "dilnoza", "Genitive opa");
assert(nameTokens("Akmalga", { query: true }).join(" ") === "akmal", "A case ending on the name");

assert(scoreName("Shaxzod akaga", "Shahzod aka") > 0.95, "A spoken name finds its written one");
assert(scoreName("Akmal", "Akmal Tursunov") > 0.95, "The first name alone is enough");
assert(scoreName("Akmal", "Dilnoza opa") < 0.5, "Different names stay apart");
assert(scoreName("Gayrat", "G‘ayrat O‘ktamov") > 0.95, "Apostrophes do not matter");

const two = resolveCustomer("Shaxzodga", customers);
assert(two.status === "choose", "Two Shahzods: the user chooses");
assert(two.status === "choose" && two.candidates.length === 2, "Both are offered");

const one = resolveCustomer("Shaxzod Toshmatov", customers);
assert(one.status === "found" && one.customer.id === 4, "The surname settles it");

const dilnoza = resolveCustomer("Dilnoza opaga", customers);
assert(dilnoza.status === "found" && dilnoza.customer.id === 2, "One Dilnoza: found");

assert(resolveCustomer("Jasur uka", customers).status === "new", "Nobody by that name: a new customer");

const byPhone = findCustomers("4567", customers);
assert(byPhone[0]?.customer.id === 1, "The end of a phone number finds its customer");

console.log("customerMatch: spoken names find their customers");
