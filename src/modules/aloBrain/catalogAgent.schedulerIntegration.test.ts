import assert from "node:assert/strict";

import {
  createCatalogRuntime
} from "./catalogAgent.runtime.js";

async function main(){

  let acquisitions=0;
  let releases=0;
  let checks=0;
  let reconciliations=0;

  const assertHeld=async()=>{
    checks++;
  };

  const runtime=createCatalogRuntime({

    acquireLock:async()=>{

      acquisitions++;

      return Object.assign(
        async()=>{
          releases++;
        },
        {assertHeld}
      );

    },

    reconcile:async(mode,context)=>{

      assert.equal(mode,"SHADOW");

      assert.equal(context,assertHeld);

      assert(context);

      await context();

      reconciliations++;

      return {
        scanned:390,
        planned:0,
        verified:0,
        errors:0
      };

    },

    log:()=>{}

  });

  const result=await runtime.runOnce();

  assert.equal(result?.errors,0);

  assert.equal(acquisitions,1);

  assert.equal(releases,1);

  assert.equal(checks,3);

  assert.equal(reconciliations,1);

  assert.equal(
    runtime.status().completedRuns,1
  );

  console.log("RUNTIME_SHARED_LOCK_CONTEXT_OK");

  console.log("SINGLE_LOCK_ACQUISITION_OK");

  console.log("V4734I_SCHEDULER_TESTS_PASSED");

}

main().catch(error=>{
  console.error(error);
  process.exitCode=1;
});
