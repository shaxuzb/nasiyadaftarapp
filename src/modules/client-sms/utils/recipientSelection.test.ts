// @ts-expect-error This standalone Node test imports the TypeScript module directly.
import { isSmsRecipientSelectable, markRecipientsSentToday, overdueRecipients, selectEligibleRecipients } from "./recipientSelection.ts";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

assert(
  isSmsRecipientSelectable({ id: 1, canSend: true, phone: "+998901234567" }),
  "a sendable recipient with a phone should be selectable",
);
assert(
  !isSmsRecipientSelectable({ id: 2, canSend: true, phone: "" }),
  "a recipient without a phone must not be selectable",
);
assert(!isSmsRecipientSelectable({ id: 4, canSend: true, phone: "+998901234567", smsSentToday: true }), "Queued today must not be selected");
assert(!isSmsRecipientSelectable({ id: 5, canSend: true, phone: "+998901234567", nextSmsAvailableDate: "2026-10-24" }), "Cooldown date blocks selection");
assert(
  !isSmsRecipientSelectable({ id: 3, canSend: false, phone: "+998901234567" }),
  "a recipient rejected by the API must not be selectable",
);
assert(
  selectEligibleRecipients([
    { id: 1, canSend: true, phone: "+998901234567" },
    { id: 2, canSend: true, phone: "" },
    { id: 3, canSend: false, phone: "+998901234567" },
  ]).has(1),
  "select all should include only sendable recipients with phones",
);
assert(
  selectEligibleRecipients([
    { id: 1, canSend: true, phone: "+998901234567" },
    { id: 2, canSend: true, phone: "" },
    { id: 3, canSend: false, phone: "+998901234567" },
  ]).size === 1,
  "select all should exclude missing-phone recipients",
);

// The SMS left cut the selection, in the list's order; those with no phone take none of them.
const many = [
  { id: 1, canSend: true, phone: "" },
  { id: 2, canSend: true, phone: "+998901234567" },
  { id: 3, canSend: true, phone: "+998901234568" },
  { id: 4, canSend: true, phone: "+998901234569" },
];
assert([...selectEligibleRecipients(many, 2)].join() === "2,3", "No more than the SMS left");
assert(selectEligibleRecipients(many, 0).size === 0, "None left, none ticked");
assert(selectEligibleRecipients(many, null).size === 3, "No limit ticks everyone");

// The late ones: longest late first, then the bigger amount; the list itself is not reordered.
const debts = [
  { id: 1, overdueAmount: 0, overdueDays: 0 },
  { id: 2, overdueAmount: 100, overdueDays: 5 },
  { id: 3, overdueAmount: 50, overdueDays: 38 },
  { id: 4, overdueAmount: 900, overdueDays: 5 },
];
assert(overdueRecipients(debts).map((item) => item.id).join() === "3,4,2", "Longest late first");
assert(debts[1].id === 2, "The loaded list keeps its order");

// Marking a client as sent today closes them to another SMS at once.
const page = [
  { id: 1, canSend: true, smsSentToday: false, phone: "+998901112233" },
  { id: 2, canSend: true, smsSentToday: false, phone: "+998901112244" },
];
const marked = markRecipientsSentToday(page, new Set([2]));
assert(marked[1].smsSentToday && !marked[1].canSend, "The sent client is closed for today");
assert(!isSmsRecipientSelectable(marked[1]), "A client sent today cannot be selected again");
assert(marked[0] === page[0], "Other clients keep their object identity");
assert(
  markRecipientsSentToday(page, new Set([99])) === page,
  "A page without the client is returned untouched",
);

console.log("SMS recipient phone eligibility tests passed");
