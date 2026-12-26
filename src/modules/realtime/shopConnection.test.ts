import assert from "node:assert/strict";
import { mock } from "node:test";
// @ts-expect-error This standalone Node test imports the TypeScript module directly.
import { createShopConnection, reconnectDelayMs, startFailureStatus } from "./shopConnection.ts";

const settle = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };

function setup(answers: (string | null)[], renew: () => void = () => undefined) {
  const state = { token: "a" as string | null, starts: [] as string[], live: false, changed: 0, shops: [] as unknown[], hubs: [] as any[] };
  const connection = createShopConnection({
    random: () => 0,
    getToken: () => state.token,
    renewToken: async () => renew(),
    onLive: (live: boolean) => { state.live = live; },
    onChanged: () => { state.changed += 1; },
    onShopChanged: (id: unknown) => state.shops.push(id),
    createHub: async (getToken: () => string) => {
      const handlers: Record<string, (data?: unknown) => void> = {};
      const hub = {
        handlers, stopped: false,
        on: (event: string, handler: (data?: unknown) => void) => { handlers[event] = handler; },
        onclose: (handler: () => void) => { handlers.close = handler; },
        start: async () => {
          state.starts.push(getToken());
          const failure = answers.shift();
          if (failure) throw new Error(failure);
        },
        stop: async () => { hub.stopped = true; },
      };
      state.hubs.push(hub);
      return hub;
    },
  });
  return { state, connection };
}

{
  assert.deepEqual([0, 1, 2, 3, 4, 20].map((n) => reconnectDelayMs(n, () => 0)), [2000, 5000, 10000, 30000, 30000, 30000]);
  assert.equal(reconnectDelayMs(0, () => 1), 17000);
  assert.equal(startFailureStatus(new Error("Failed to complete negotiation with the server: Error: : Status code '401'")), 401);
  assert.equal(startFailureStatus(new Error("Network request failed")), null);

  mock.timers.enable({ apis: ["setTimeout", "Date"] });

  // Connects, listens, is lost and comes back; stopped, it says nothing more.
  let { state, connection } = setup([null, "down", null]);
  connection.start();
  await settle();
  assert.equal(state.live, true);
  state.hubs[0].handlers.changed({ organizationId: 1 });
  state.hubs[0].handlers.shopChanged({ organizationId: 64 });
  state.hubs[0].handlers.shopChanged(null);
  assert.deepEqual([state.changed, state.shops], [1, [64, null]]);
  state.hubs[0].handlers.close();
  assert.equal(state.live, false);
  mock.timers.tick(1999); await settle();
  assert.equal(state.starts.length, 1);
  mock.timers.tick(1); await settle();
  assert.equal(state.starts.length, 2);
  mock.timers.tick(5000); await settle();
  assert.deepEqual([state.starts.length, state.live], [3, true]);
  connection.stop();
  assert.deepEqual([state.live, state.hubs[2].stopped], [false, true]);
  state.hubs[2].handlers.changed({ organizationId: 1 });
  state.hubs[2].handlers.close();
  mock.timers.tick(600_000); await settle();
  assert.deepEqual([state.changed, state.starts.length], [1, 3]);

  // 401: renewed once and back at once with the new token.
  const renewed = setup(["x Status code '401'", null], () => { renewed.state.token = "b"; });
  renewed.connection.start();
  await settle();
  assert.deepEqual([renewed.state.starts, renewed.state.live], [["a", "b"], true]);
  renewed.connection.stop();

  // 401 with nothing newer: the refused token is not sent again.
  const refused = setup(["x Status code '401'", null]);
  refused.connection.start();
  await settle();
  for (let i = 0; i < 5; i += 1) { mock.timers.tick(60_000); await settle(); }
  assert.deepEqual(refused.state.starts, ["a"]);
  refused.state.token = "c";
  mock.timers.tick(60_000); await settle();
  assert.deepEqual(refused.state.starts, ["a", "c"]);
  refused.connection.stop();

  // No such hub on this server: left alone until the next start.
  const missing = setup(["x Status code '404'", null]);
  missing.connection.start();
  await settle();
  mock.timers.tick(600_000); await settle();
  assert.equal(missing.state.starts.length, 1);
  missing.connection.start();
  await settle();
  assert.equal(missing.state.live, true);
  missing.connection.stop();

  mock.timers.reset();
  console.log("Shop connection: signals, reconnect waits, renewed and refused tokens, missing hub passed");
}
