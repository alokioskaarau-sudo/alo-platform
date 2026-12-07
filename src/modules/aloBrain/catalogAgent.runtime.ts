export const RUNTIME_VERSION = "V4732A";

export type AgentMode = "SHADOW" | "APPLY";

export type AgentResult = {
  scanned: number;
  planned: number;
  verified: number;
  errors: number;
};

export type AgentDependencies = {
  acquireLock: () => Promise<
    (() => Promise<void>) | null
  >;

  reconcile: (
    mode: AgentMode
  ) => Promise<AgentResult>;

  log: (
    event: Record<string, unknown>
  ) => void;
};

export function createCatalogRuntime(
  deps: AgentDependencies,
  options: {
    mode?: AgentMode;
    intervalMs?: number;
  } = {}
) {

  const mode = options.mode ?? "SHADOW";

  const intervalMs = Math.max(
    60000,
    options.intervalMs ?? 900000
  );

  let running = false;
  let stopped = true;
  let timer: ReturnType<typeof setTimeout> | null = null;

  let completedRuns = 0;
  let failedRuns = 0;
  let skippedRuns = 0;

  let lastStartedAt: string | null = null;
  let lastFinishedAt: string | null = null;
  let lastError: string | null = null;
  let lastResult: AgentResult | null = null;

  function log(
    event: string,
    data: Record<string, unknown> = {}
  ) {

    try {

      deps.log({
        component: "ALO_BRAIN_CATALOG",
        version: RUNTIME_VERSION,
        mode,
        event,
        timestamp: new Date().toISOString(),
        ...data
      });

    } catch {

      // Logging failures must not lock the agent.

    }

  }

  async function runOnce() {

    if (running) {

      skippedRuns++;

      log("RUN_SKIPPED", {
        reason: "LOCAL_RUN_ACTIVE"
      });

      return null;

    }

    running = true;

    let release: (() => Promise<void>) | null = null;

    try {

      release = await deps.acquireLock();

      if (!release) {

        skippedRuns++;

        log("RUN_SKIPPED", {
          reason: "DISTRIBUTED_LOCK_ACTIVE"
        });

        return null;

      }

      lastStartedAt = new Date().toISOString();

      log("RUN_STARTED");

      const result = await deps.reconcile(mode);

      lastResult = result;

      if (result.errors > 0) {

        failedRuns++;

        lastError = "RECONCILIATION_ERRORS";

        log("RUN_PARTIAL", { ...result });

      } else {

        completedRuns++;

        lastError = null;

        log("RUN_COMPLETED", { ...result });

      }

      return result;

    } catch (error) {

      failedRuns++;

      lastError = error instanceof Error
        ? error.message
        : "UNKNOWN_ERROR";

      log("RUN_FAILED", {
        error: lastError
      });

      return null;

    } finally {

      try {

        if (release) {

          await release();

        }

      } catch {

        log("LOCK_RELEASE_FAILED");

      } finally {

        lastFinishedAt = new Date().toISOString();

        running = false;

      }

    }

  }

  function schedule(delay: number) {

    if (stopped) return;

    timer = setTimeout(async () => {

      timer = null;

      await runOnce();

      schedule(intervalMs);

    }, delay);

  }

  function start() {

    if (!stopped) return;

    stopped = false;

    log("SCHEDULER_STARTED", {
      intervalMs
    });

    schedule(0);

  }

  function stop() {

    stopped = true;

    if (timer) {

      clearTimeout(timer);

      timer = null;

    }

    log("SCHEDULER_STOPPED");

  }

  function status() {

    return {

      version: RUNTIME_VERSION,

      mode,

      running,

      scheduled: !stopped,

      intervalMs,

      completedRuns,

      failedRuns,

      skippedRuns,

      lastStartedAt,

      lastFinishedAt,

      lastError,

      lastResult

    };

  }

  return {
    start,
    stop,
    runOnce,
    status
  };

}
