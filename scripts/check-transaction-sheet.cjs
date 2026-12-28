const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

function load(file, dependencies = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    require: (name) => {
      if (name in dependencies) return dependencies[name];
      throw new Error(`Unexpected dependency: ${name}`);
    },
  }, { filename: file });
  return exports;
}

const filename = "src/bottom-sheet/sheets/TransactionSheet.tsx";
const code = ts.transpileModule(
  fs.readFileSync(filename, "utf8") +
    "\nexport const controllerUnderTest = useTransactionController;\nexport const formatUnderTest = formatAmountInput;",
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
    },
  },
).outputText;

const queryExports = load("src/core/query/queryKeys.ts");
const amountInput = load("src/utils/amountInput.ts");
const organizationScope = load("src/core/query/organizationScope.ts");
const clientInvalidation = load("src/core/query/clientInvalidation.ts", {
  "./liveChanges": load("src/core/query/liveChanges.ts"),
  "./queryKeys": queryExports,
});

function createHarness({
  amount = "200 000",
  balance = 500000,
  failure = false,
  unreachable = false,
  knownDown = false,
  noInternet = false,
  type = "debt",
  heard = null,
  balanceNow,
} = {}) {
  let stateIndex = 0;
  const seeds = [amount, "Test izoh", null, type, null, heard, null];
  const updates = [];
  const calls = [];
  const messages = [];
  const locks = [];
  const invalidations = [];
  const queued = [];
  let closes = 0;
  let reviewNotes = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const mocks = {
    react: {
      createContext: () => ({}),
      memo: (component) => component,
      useCallback: (callback) => callback,
      useState: () => {
        const index = stateIndex++;
        return [seeds[index], (next) => updates.push([index, typeof next === "function" ? next(seeds[index]) : next])];
      },
      useRef: (value) => ({ current: value }),
      default: {
        memo: (component) => component,
        useCallback: (callback) => callback,
      },
    },
    "react-native": { Keyboard: { dismiss() {} } },
    "@expo/vector-icons/Ionicons": {},
    "@gorhom/bottom-sheet": {},
    "../AndroidSheetKeyboardBridge": {}, // UI behavior has its own keyboard regression test.
    "../../modules/ai-assistant/components/TransactionVoiceAssist": {}, // Fills the fields; never saves.
    "../../modules/ai-assistant/backend/aiContract": {},
    "../../modules/ai-assistant/backend/openTransaction": {},
    "../../services/clientsApi": {
      getClientById: async () => {
        if (balanceNow === null) throw new Error("no answer");
        return { currentBalance: balanceNow };
      },
    },
    "react-native-keyboard-controller": {
      KeyboardController: { dismiss: () => Promise.resolve() },
    },
    "react-native-safe-area-context": {},
    "@tanstack/react-query": {
      useQueryClient: () => ({
        invalidateQueries: (key) => {
          invalidations.push(key.queryKey);
          return Promise.resolve();
        },
      }),
    },
    "../../context/ToastContext": {
      useToast: () => ({ showToast: (...args) => messages.push(args) }),
    },
    "../../context/AppContext": {
      useApp: () => ({
        getCustomerById: () => ({ fullName: "Ali", phone: "+998901234567" }),
      }),
    },
    "../../context/AuthContext": {
      useAuth: () => ({
        user: { id: 9, organizationId: 7 },
        currentOrganization: { id: 7, name: "Test organization" },
      }),
    },
    "../../utils": { getInitials: () => "AL" },
    "../../utils/haptics": { hapticError() {}, hapticSuccess() {} },
    "../../i18n": {
      formatLocalizedDisplayedBalance: () => "0 so'm",
      getLocalizedApiErrorMessage: () => "Saqlanmadi",
      useTranslation: () => ({ locale: "uz", t: (key) => key }),
    },
    "../../modules/transactions/services/transactionsService": {
      createClientTransaction: async (...args) => {
        calls.push(args);
        await gate;
        if (balanceNow !== undefined) {
          const error = new Error("changed");
          error.response = { status: 409, data: { code: "BALANCE_CHANGED" } };
          throw error;
        }
        if (failure) throw new Error("offline");
        if (unreachable) {
          const error = new Error("no answer");
          error.unreachable = true;
          throw error;
        }
      },
    },
    "expo-crypto": { randomUUID: () => "6f1c1a52-3b0e-4c86-9a63-0f4f9c1b2d11" },
    "../../utils/amountInput": amountInput,
    "../../modules/offline/state/connectionNotice": { requireInternet: () => !noInternet },
    "../../modules/currency/hooks/useMoney": {
      useMoney: () => ({ currencyCode: "UZS", label: "so'm", allowsFraction: false, format: String, formatBalance: String }),
    },
    "../../modules/offline/db/savedDataRepository": { loadClientAlias: async () => null },
    "../../modules/offline/sync/offlineWrites": {
      isUnreachableWrite: (error) => error?.unreachable === true,
      shouldQueueRightAway: () => knownDown,
      queueTransactionCreate: async (input) => {
        queued.push(input);
      },
    },
    "../../core/query/clientInvalidation": clientInvalidation,
    "../../core/query/organizationScope": organizationScope,
    "../../hooks/useTheme": {},
    "../../utils/apiError": { getApiErrorMessage: () => "Saqlanmadi" },
    "../../modules/clients/components/BlacklistBadge": {},
    "../../modules/transactions/components/DueDateField": {},
    "../../modules/app-review/services/reviewPrompt": {
      noteSuccessfulTransaction: () => {
        reviewNotes++;
      },
    },
    "../../modules/clients/utils/blacklist": {
      isCustomerBlacklisted: (customer) => customer.isBlacklisted === true,
    },
    // Shows what is known about the customer; never writes anything.
    "../../modules/clients/components/CustomerAiButton": {},
    "../../theme/scale": { ms: (size) => size },
  };
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    require: (name) => {
      if (name in mocks) return mocks[name];
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  const controller = exports.controllerUnderTest({
    props: { customerId: 82, currentBalance: balance, type },
    closeSheet: () => {
      closes++;
    },
    setDismissLocked: (value) => locks.push(value),
  });
  return {
    controller,
    calls,
    messages,
    locks,
    invalidations,
    queued,
    updates,
    release,
    closed: () => closes,
    reviewNotes: () => reviewNotes,
    format: exports.formatUnderTest,
  };
}

async function main() {
  const debt = createHarness();
  assert.equal(debt.controller.nextBalance, 700000);
  assert.equal(
    debt.controller.blacklisted,
    false,
    "A customer who is not blacklisted must not get the warning",
  );
  assert.equal(debt.format("000200000"), "200 000");
  assert.equal(debt.format("120,5", true), "120,5", "Cents for the currencies that have them");
  const usd = createHarness({ amount: "120,50" });
  usd.release();
  await usd.controller.save("debt");
  assert.equal(usd.calls[0][1].amount, 120.5, "Cents are sent as the amount");
  const pending = debt.controller.save("debt");
  await debt.controller.save("payment");
  assert.equal(
    debt.calls.length,
    1,
    "Double taps across the two buttons must create only one transaction",
  );
  assert.equal(debt.calls[0][1].type, "debt");
  assert.equal(debt.calls[0][1].amount, 200000);
  assert.equal(debt.calls[0][1].note, "Test izoh");
  assert.equal(
    debt.calls[0][1].uuid,
    "6f1c1a52-3b0e-4c86-9a63-0f4f9c1b2d11",
    "Every write carries the phone's uuid, so a repeat is never recorded twice",
  );
  debt.release();
  await pending;
  assert.equal(debt.closed(), 1);
  assert.equal(
    debt.reviewNotes(),
    1,
    "A saved transaction counts once towards the store rating prompt",
  );
  assert.deepEqual(debt.locks, [true, false]);
  assert.ok(
    debt.invalidations.length > 0 && debt.invalidations.every((key) => key[1] === 7),
    "Refresh only the active organization",
  );
  assert.ok(
    debt.invalidations.some(
      (key) => JSON.stringify(key) === JSON.stringify(["transactions", 7, "history", 82]),
    ),
    "Transaction must refresh the active client's history",
  );
  assert.ok(
    debt.invalidations.some(
      (key) => JSON.stringify(key) === JSON.stringify(["client-sms", 7, "recipients"]),
    ),
    "Transaction must refresh balance-dependent SMS recipients",
  );

  const payment = createHarness({ balance: 100000, type: "payment" });
  assert.equal(
    payment.controller.nextBalance,
    -100000,
    "Overpayment must remain a credit instead of being clamped to zero",
  );
  payment.release();
  await payment.controller.save("payment");
  assert.equal(payment.calls[0][1].type, "payment");
  const credit = createHarness({ balance: -500000 });
  assert.equal(
    credit.controller.nextBalance,
    -300000,
    "Existing credit must be included when adding debt",
  );

  const invalid = createHarness({ amount: "0" });
  await invalid.controller.save("debt");
  assert.equal(invalid.calls.length, 0);
  const failed = createHarness({ failure: true });
  failed.release();
  await failed.controller.save("debt");
  assert.equal(failed.closed(), 0, "Failed saves must keep the form open");
  assert.equal(
    failed.reviewNotes(),
    0,
    "A failed save must never lead to a rating prompt",
  );
  assert.equal(invalid.reviewNotes(), 0);
  assert.equal(failed.locks.at(-1), false);
  await failed.controller.save("debt");
  assert.equal(failed.calls.length, 2, "Allow a retry after failure");
  assert.equal(failed.queued.length, 0, "A refused write is never queued");

  const offline = createHarness({ unreachable: true });
  offline.release();
  await offline.controller.save("debt");
  assert.equal(offline.queued.length, 1, "With no answer from the server the write is queued");
  assert.equal(offline.queued[0].data.uuid, offline.calls[0][1].uuid, "The queued copy keeps the same uuid");
  assert.equal(offline.queued[0].organizationId, 7);
  assert.equal(offline.queued[0].userId, 9);
  assert.equal(offline.closed(), 1, "A queued write closes the sheet like a saved one");
  assert.equal(offline.invalidations.length, 0, "Nothing new on the server: nothing to refetch");
  assert.equal(offline.messages.at(-1)[0], "offline.queuedTransaction");

  const down = createHarness({ knownDown: true });
  down.release();
  await down.controller.save("payment");
  assert.equal(down.calls.length, 0, "Server known down: no request left waiting for its timeout");
  assert.equal(down.queued.length, 1, "Server known down: queued at once");
  assert.equal(down.queued[0].data.type, "payment");
  assert.equal(down.closed(), 1);

  const said = { amount: 200000, expectedBalance: 200000, idempotencyKey: "k-1" };
  const payoff = async (balanceNow) => {
    const sheet = createHarness({ balance: 200000, type: "payment", heard: said, balanceNow });
    sheet.release();
    await sheet.controller.save("payment");
    assert.equal(sheet.calls[0][1].expectedBalance, 200000, "A payoff says which balance it was for");
    assert.equal(sheet.calls.length, 1, "Never saved again without the user");
    assert.equal(sheet.closed(), 0);
    assert.equal(sheet.locks.at(-1), false);
    return { fresh: sheet.updates.find(([index]) => index === 6)?.[1], heard: sheet.updates.find(([index]) => index === 5)[1], message: sheet.messages.at(-1)[0] };
  };
  const more = await payoff(350000);
  assert.equal(more.fresh, 350000, "The form shows the balance as it is now");
  assert.equal(more.heard.amount, 350000);
  assert.equal(more.heard.expectedBalance, 350000, "Saved again, it is checked again");
  assert.equal(more.message, "ai.voice.balanceRenewed");
  const closedDebt = await payoff(0);
  assert.equal(closedDebt.heard.expectedBalance, null, "Nothing is owed any more");
  assert.equal(closedDebt.message, "ai.voice.balanceChanged");
  const silent = await payoff(null);
  assert.equal(silent.fresh, undefined, "No answer: the old balance is not replaced by a guess");
  assert.equal(silent.heard.amount, 200000);

  const disconnected = createHarness({ noInternet: true });
  disconnected.release();
  await disconnected.controller.save("debt");
  assert.equal(disconnected.calls.length + disconnected.queued.length, 0, "No internet: nothing sent, nothing queued");
  assert.equal(disconnected.closed(), 0, "The sheet stays, with what was typed");
  console.log(
    "Transaction sheet: debt/payment payloads, uuid, offline queue, duplicate submits, active-organization invalidation, credit balances, validation and retry checks passed",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
