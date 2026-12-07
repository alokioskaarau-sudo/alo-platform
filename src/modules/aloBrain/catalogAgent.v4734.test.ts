import assert from "node:assert/strict";

import {

  createCatalogRuntime,

  type AgentResult

} from "./catalogAgent.runtime.js";

async function main() {

  const result: AgentResult = {

    scanned: 390,

    planned: 0,

    verified: 0,

    errors: 0

  };

  const events: string[] = [];

  let checks = 0;
  let releases = 0;

  const runtime = createCatalogRuntime({

    acquireLock: async () =>

      Object.assign(

        async () => {

          releases++;

        },

        {

          assertHeld: async () => {

            checks++;

          }

        }

      ),

    reconcile: async () => result,

    log: e => events.push(String(e.event))

  });

  assert.deepEqual(

    await runtime.runOnce(),

    result

  );

  assert.equal(checks, 2);

  assert.equal(releases, 1);

  assert.equal(runtime.status().completedRuns, 1);

  console.log("LOCK_PRE_POST_VALIDATION_OK");

  let lockChecks = 0;

  const lost = createCatalogRuntime({

    acquireLock: async () =>

      Object.assign(

        async () => {},

        {

          assertHeld: async () => {

            lockChecks++;

            if (lockChecks === 2) {

              throw Error("SIMULATED_LOCK_LOSS");

            }

          }

        }

      ),

    reconcile: async () => result,

    log: () => {}

  });

  assert.equal(await lost.runOnce(), null);

  assert.equal(lost.status().completedRuns, 0);

  assert.equal(lost.status().failedRuns, 1);

  console.log("LOCK_LOSS_NOT_COUNTED_AS_SUCCESS");

  const releaseFailure = createCatalogRuntime({

    acquireLock: async () => async () => {

      throw Error("SIMULATED_RELEASE_FAILURE");

    },

    reconcile: async () => result,

    log: () => {}

  });

  assert.equal(await releaseFailure.runOnce(), null);

  assert.equal(

    releaseFailure.status().completedRuns,

    0

  );

  assert.equal(

    releaseFailure.status().failedRuns,

    1

  );

  console.log("RELEASE_FAILURE_PROTECTED");

  let reconcileCalls = 0;

  const apply = createCatalogRuntime({

    acquireLock: async () => async () => {},

    reconcile: async () => {

      reconcileCalls++;

      return result;

    },

    log: () => {}

  }, {

    mode: "APPLY"

  });

  assert.equal(await apply.runOnce(), null);

  assert.equal(reconcileCalls, 0);

  console.log("APPLY_MODE_BLOCKED");

  let finish!: (r: AgentResult) => void;

  let started!: () => void;

  const startedPromise = new Promise<void>(r => {

    started = r;

  });

  const pending = new Promise<AgentResult>(r => {

    finish = r;

  });

  let schedulerCalls = 0;

  const scheduler = createCatalogRuntime({

    acquireLock: async () => async () => {},

    reconcile: async () => {

      schedulerCalls++;

      started();

      return pending;

    },

    log: () => {}

  });

  try {

    scheduler.start();

    await startedPromise;

    scheduler.stop();

    scheduler.start();

    await new Promise(r => setTimeout(r, 20));

    finish(result);

    await new Promise(r => setTimeout(r, 20));

    assert.equal(schedulerCalls, 1);

    assert.equal(scheduler.status().scheduled, true);

    assert.equal(scheduler.status().completedRuns, 1);

  } finally {

    scheduler.stop();

  }

  console.log("SCHEDULER_GENERATION_PROTECTED");

  console.log("V4734A_SAFETY_TESTS_PASSED");

}

main().catch(error => {

  console.error(error);

  process.exitCode = 1;

});
