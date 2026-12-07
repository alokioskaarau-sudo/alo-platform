import assert from "node:assert/strict";

import {
  createCatalogRuntime
} from "./catalogAgent.runtime.js";

async function main() {

  let releases = 0;
  let executions = 0;

  const result = {
    scanned: 390,
    planned: 2,
    verified: 0,
    errors: 0
  };

  const deps = {

    acquireLock: async () => {

      return async () => {
        releases++;
      };

    },

    reconcile: async (mode: string) => {

      assert.equal(mode, "SHADOW");

      executions++;

      return result;

    },

    log: () => {}

  };

  const runtime = createCatalogRuntime(deps);

  assert.equal(
    runtime.status().mode,
    "SHADOW"
  );

  assert.equal(
    runtime.status().intervalMs,
    900000
  );

  const first = await runtime.runOnce();

  assert.deepEqual(first, result);
  assert.equal(releases, 1);
  assert.equal(executions, 1);

  assert.equal(
    runtime.status().completedRuns,
    1
  );

  const concurrent = await Promise.all([
    runtime.runOnce(),
    runtime.runOnce()
  ]);

  assert.equal(
    concurrent.filter(Boolean).length,
    1
  );

  assert.equal(
    runtime.status().skippedRuns,
    1
  );

  const locked = createCatalogRuntime({

    ...deps,

    acquireLock: async () => null

  });

  assert.equal(
    await locked.runOnce(),
    null
  );

  assert.equal(
    locked.status().skippedRuns,
    1
  );

  let fail = true;

  const recovery = createCatalogRuntime({

    ...deps,

    reconcile: async () => {

      if (fail) {

        throw Error("SYNTHETIC_FAILURE");

      }

      return result;

    }

  });

  await recovery.runOnce();

  assert.equal(
    recovery.status().failedRuns,
    1
  );

  assert.equal(
    recovery.status().running,
    false
  );

  fail = false;

  await recovery.runOnce();

  assert.equal(
    recovery.status().completedRuns,
    1
  );

  assert.equal(
    recovery.status().lastError,
    null
  );

  const partial = createCatalogRuntime({

    ...deps,

    reconcile: async () => ({
      ...result,
      errors: 1
    })

  });

  await partial.runOnce();

  assert.equal(
    partial.status().failedRuns,
    1
  );

  runtime.start();
  runtime.start();

  assert.equal(
    runtime.status().scheduled,
    true
  );

  runtime.stop();

  assert.equal(
    runtime.status().scheduled,
    false
  );

  console.log("RUNTIME_SHADOW_DEFAULT_OK");
  console.log("RUNTIME_LOCAL_LOCK_OK");
  console.log("RUNTIME_DISTRIBUTED_LOCK_CONTRACT_OK");
  console.log("RUNTIME_FAILURE_RECOVERY_OK");
  console.log("RUNTIME_PARTIAL_FAILURE_OK");
  console.log("RUNTIME_SCHEDULER_CONTROL_OK");

}

main().catch(error => {

  console.error(error);
  process.exitCode = 1;

});
