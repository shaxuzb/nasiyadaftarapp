/**
 * The live connection to the shop (SignalR, /hubs/shop): it only says that
 * something changed. Kept up while wanted: lost, it is tried again after 2, 5,
 * 10 and 30 s, then every 30-60 s, each with up to 15 s added by chance so
 * the phones do not all come back at once. It never shows an error: without
 * it the app works as before. No React Native here, so it is tested alone.
 */

export interface ShopHub {
  on(event: string, handler: (data: unknown) => void): void;
  onclose(handler: () => void): void;
  start(): Promise<void>;
  stop(): Promise<void>;
}

export interface ShopConnectionOptions {
  createHub: (getToken: () => string) => Promise<ShopHub>;
  getToken: () => string | null;
  /** The server refused the token: gets a new one if it has expired. */
  renewToken: () => Promise<unknown>;
  onChanged: (organizationId: number | null) => void;
  onShopChanged: (organizationId: number | null) => void;
  onLive: (live: boolean) => void;
  random?: () => number;
}

const FIRST_DELAYS_MS = [2_000, 5_000, 10_000, 30_000];
/** Up at least this long, a connection counts as a good one. */
const STEADY_AFTER_MS = 30_000;

export function reconnectDelayMs(failures: number, random: () => number = Math.random): number {
  const base = FIRST_DELAYS_MS[failures] ?? 30_000 + random() * 30_000;
  return Math.round(base + random() * 15_000);
}

/** The HTTP status in a failed start; SignalR gives it only in its message. */
export function startFailureStatus(error: unknown): number | null {
  const { statusCode, message } = (error ?? {}) as { statusCode?: unknown; message?: unknown };
  if (typeof statusCode === "number") return statusCode;
  const found = /status code '(\d{3})'/i.exec(typeof message === "string" ? message : "");
  return found ? Number(found[1]) : null;
}

function readOrganizationId(data: unknown): number | null {
  const id = (data as { organizationId?: unknown } | null | undefined)?.organizationId;
  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : null;
}

export function createShopConnection(options: ShopConnectionOptions) {
  const random = options.random ?? Math.random;
  // Each start and stop begins a new run; what an older one still brings is dropped.
  let run = 0;
  let hub: ShopHub | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let failures = 0;
  let refusedToken: string | null = null;

  function retry(own: number) {
    if (own !== run) return;
    timer = setTimeout(() => void connect(own), reconnectDelayMs(failures, random));
    failures += 1;
  }

  async function connect(own: number): Promise<void> {
    timer = null;
    const token = options.getToken();
    // The same refused token is not sent again; a new one may come with any request.
    if (!token || token === refusedToken) return retry(own);

    let next: ShopHub | null = null;
    try {
      next = await options.createHub(() => options.getToken() ?? "");
      if (own !== run) return;
      hub = next;
      let openedAt: number | null = null;
      next.on("changed", (data) => {
        if (own === run) options.onChanged(readOrganizationId(data));
      });
      next.on("shopChanged", (data) => {
        if (own === run) options.onShopChanged(readOrganizationId(data));
      });
      next.onclose(() => {
        if (own !== run || openedAt === null) return;
        hub = null;
        options.onLive(false);
        if (Date.now() - openedAt >= STEADY_AFTER_MS) failures = 0;
        retry(own);
      });
      await next.start();
      if (own !== run) {
        void next.stop().catch(() => undefined);
        return;
      }
      openedAt = Date.now();
      refusedToken = null;
      options.onLive(true);
    } catch (error) {
      if (own !== run) return;
      hub = null;
      const status = startFailureStatus(error);
      // This server has no live updates yet: not asked again until the next start.
      if (status === 404) return;
      if (status === 401) {
        refusedToken = token;
        await options.renewToken().catch(() => undefined);
        if (own !== run) return;
        const renewed = options.getToken();
        if (renewed && renewed !== token) return connect(own);
      }
      retry(own);
    }
  }

  function stop() {
    run += 1;
    if (timer) clearTimeout(timer);
    timer = null;
    const old = hub;
    hub = null;
    options.onLive(false);
    void old?.stop().catch(() => undefined);
  }

  return {
    start() {
      stop();
      failures = 0;
      refusedToken = null;
      void connect(run);
    },
    stop,
  };
}
