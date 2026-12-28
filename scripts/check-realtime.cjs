const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const { QueryClient, QueryObserver } = require("@tanstack/react-query");

// Phones of one shop see each other's changes at once: SignalR says that
// something changed, /sync/changes says what, and only those rows are drawn.
// The connection itself and the row changes have unit tests of their own.
const read = (file) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");

const controller = read("src/modules/realtime/RealtimeController.tsx");
const sync = read("src/modules/offline/components/OfflineSyncController.tsx");
const cache = read("src/modules/offline/sync/changesToCache.ts");
const hub = read("src/modules/realtime/shopHub.ts");

assert.match(read("App.tsx"), /<RealtimeController \/>/, "The live connection runs for the whole app");
assert.match(hub, /\/hubs\/shop/);
assert.match(hub, /LogLevel\.None/, "A lost connection shows and logs no error");
assert.match(controller, /const wanted = inFront && userId !== null && organizationId !== null && status !== "offline" && !serverDown;/, "Closed in the background, signed out, offline or with the server down");
assert.match(controller, /state !== "background"/);
assert.doesNotMatch(controller, /showToast\([^)]*"error"\)/, "No error is shown for the live connection");
assert.match(sync, /onChangesRequested\(\(\) => void run\(\{ pull: true, refresh: false, signal: true \}\)\)/, "A signal joins the one round at a time");
assert.match(cache, /fetchStatus !== "fetching"/, "An answer already on its way cannot bring an old row back");
assert.match(cache, /cursor: null/, "Laying a page over again never moves the cursor back");

function load(file, dependencies = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    setTimeout,
    require: (name) => {
      if (name in dependencies) return dependencies[name];
      throw new Error(`Unexpected dependency: ${name}`);
    },
  }, { filename: file });
  return exports;
}

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

// The real cache code on a real QueryClient; only the server and the phone's copy are stand-ins.
async function main() {
  const { queryKeys } = load("src/core/query/queryKeys.ts");
  const invalidation = load("src/core/query/clientInvalidation.ts", {
    "./queryKeys": { queryKeys },
    "./liveChanges": load("src/core/query/liveChanges.ts"),
  });
  const removed = [];
  const kept = [];
  const read = [];
  const { showChangesPage, finishScreenChanges, noScreenChanges } = load("src/modules/offline/sync/changesToCache.ts", {
    "../../../core/query/clientInvalidation": invalidation,
    "../../../core/query/queryKeys": { queryKeys },
    "../../clients/services/clientsService": {
      getClientById: async (id) => { read.push(id); return { id, uuid: `u${id}`, currentBalance: 0, isBlacklisted: false }; },
    },
    "../db/savedDataRepository": { applyChangesPage: async (scope, page) => { kept.push(page.cursor); }, saveCustomer: () => undefined },
    "./changesOnScreen": load("src/modules/offline/sync/changesOnScreen.ts"),
    "../state/removedCustomers": { reportCustomersRemoved: (ids) => removed.push(...ids) },
  });
  const customer = (id, currentBalance, extra = {}) => ({ id, uuid: `u${id}`, fullName: "A", phone: "", note: "", currentBalance, ...extra });
  const page = (part) => ({ organizationId: 7, clients: [], transactions: [], deletedClientUuids: [], deletedTransactionUuids: [], cursor: "7:9", hasMore: false, ...part });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
  const list = queryKeys.clients(7);
  const reports = ["reports", 7, "x"];
  let requests = 0;
  let answer;
  const observer = new QueryObserver(client, { queryKey: list, queryFn: () => { requests += 1; return new Promise((resolve) => { answer = resolve; }); } });
  client.setQueryData(list, [customer(1, 10), customer(2, 20), customer(3, 30, { isBlacklisted: true })]);
  client.setQueryData(reports, {});
  client.setQueryData(queryKeys.clients(8), [customer(1, 10)]);
  const stop = observer.subscribe(() => undefined);

  // One customer changed: one row, no request for the list, reports marked.
  const before = client.getQueryData(list);
  let round = noScreenChanges();
  showChangesPage(client, 7, page({ clients: [customer(2, 5)] }), round);
  await finishScreenChanges(client, 7, round);
  assert.equal(client.getQueryData(list)[1].currentBalance, 5);
  assert.equal(client.getQueryData(list)[0], before[0], "Other rows are not drawn again");
  assert.equal(requests, 0, "The whole list is not read again");
  assert.equal(client.getQueryState(reports).isInvalidated, true);
  assert.equal(client.getQueryData(queryKeys.clients(8))[0].currentBalance, 10, "Another shop is untouched");

  // Nothing new (the echo of an own write): nothing happens.
  const same = client.getQueryData(list);
  round = noScreenChanges();
  showChangesPage(client, 7, page({}), round);
  assert.equal(round.changed, false);
  assert.equal(client.getQueryData(list), same);

  // A list asked for before the change and answered after it.
  void client.refetchQueries({ queryKey: list, exact: true });
  await tick();
  showChangesPage(client, 7, page({ clients: [customer(1, 77)] }), noScreenChanges());
  answer([customer(1, 10), customer(2, 5), customer(3, 30, { isBlacklisted: true })]);
  await tick(20);
  assert.equal(client.getQueryData(list)[0].currentBalance, 77, "A late answer does not bring the old row back");
  assert.deepEqual(kept, [null], "The phone's copy is put right too, the cursor left alone");

  // A blacklisted customer paid: read on their own. A removed one is told.
  round = noScreenChanges();
  showChangesPage(client, 7, page({ clients: [customer(3, 0)], deletedClientUuids: ["u2"] }), round);
  await finishScreenChanges(client, 7, round);
  assert.deepEqual([read, removed], [[3], [2]]);
  assert.equal(client.getQueryData(list).find((item) => item.id === 3).isBlacklisted, false);
  assert.equal(client.getQueryData(list).some((item) => item.id === 2), false);
  assert.equal(requests, 1);

  stop();
  client.clear();
  console.log("Realtime: one connection, quiet, changed rows only, late answers and removals passed");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
