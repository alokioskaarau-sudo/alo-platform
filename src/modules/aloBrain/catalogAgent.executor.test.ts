import assert from "node:assert/strict";

import type {
  AssignmentOperation
} from "./catalogAgent.assignment.js";

import {
  operationKey
} from "./catalogAgent.queuePolicy.js";

import {

  executeAssignment,

  createMetafieldInput,

  type ExecutorDependencies,

  type ExecutionJob,

  type WriteEvidence

} from "./catalogAgent.executor.js";

const operation: AssignmentOperation = {

  id:"gid://shopify/Product/123",

  title:"SYNTHETIC RAMUNE TEST",

  coreId:"synthetic-core",

  expectedUpdatedAt:"2026-12-07T12:00:00Z",

  expectedSubcategory:null,

  collection:"drinks",

  subcategory:"Softdrinks",

  inventory:10,

  reason:"BEVERAGE_IDENTITY_PRIORITY",

  action:"CREATE_SUBCATEGORY",

  requiresFreshValidation:true,

  compareDigest:null

};

const job:ExecutionJob = {

  queueId:"synthetic-queue",

  operationKey:operationKey(operation),

  operation

};

const evidence:WriteEvidence = {

  value:"Softdrinks",

  compareDigest:"synthetic-digest",

  updatedAt:"2026-12-07T12:01:00Z"

};

async function main(){

  const input=createMetafieldInput(operation);

  assert.equal(input.namespace,"alo");

  assert.equal(input.key,"now_subcategory");

  assert.equal(input.compareDigest,null);

  console.log("CREATE_ONLY_MUTATION_INPUT_OK");

  const events:string[]=[];

  const defaults:ExecutorDependencies={

    enabled:()=>true,

    assertLockHeld:async()=>{},

    claim:async()=>{

      events.push("CLAIM");

      return true;

    },

    revalidate:async()=>{

      events.push("REVALIDATE");

      return operation;

    },

    beginIntent:async()=>{

      events.push("INTENT");

    },

    createMetafield:async()=>{

      events.push("WRITE");

      return evidence;

    },

    readMetafield:async()=>{

      events.push("READ");

      return evidence;

    },

    finalize:async()=>{

      events.push("FINALIZE");

    },

    block:async()=>{

      events.push("BLOCK");

    },

    recovery:async()=>{

      events.push("RECOVERY");

    }

  };

  async function run(

    overrides:Partial<ExecutorDependencies>

  ){

    events.length=0;

    return executeAssignment(

      job,

      {...defaults,...overrides}

    );

  }

  assert.equal(

    (await run({})).state,

    "VERIFIED"

  );

  assert.deepEqual(events,[

    "CLAIM",

    "REVALIDATE",

    "INTENT",

    "WRITE",

    "READ",

    "FINALIZE"

  ]);

  console.log("FULL_EXECUTION_SEQUENCE_OK");

  assert.equal(

    (await run({

      enabled:()=>false

    })).state,

    "DISABLED"

  );

  assert.equal(events.length,0);

  console.log("KILL_SWITCH_PROTECTED");

  assert.equal(

    (await run({

      claim:async()=>false

    })).state,

    "CLAIM_SKIPPED"

  );

  assert.equal(events.includes("WRITE"),false);

  console.log("DUPLICATE_CLAIM_PROTECTED");

  assert.equal(

    (await run({

      revalidate:async()=>null

    })).state,

    "BLOCKED"

  );

  assert.equal(events.includes("WRITE"),false);

  console.log("LIVE_ELIGIBILITY_PROTECTED");

  assert.equal(

    (await run({

      revalidate:async()=>({

        ...operation,

        subcategory:"Limonaden"

      })

    })).state,

    "BLOCKED"

  );

  assert.equal(events.includes("WRITE"),false);

  console.log("CHANGED_CLASSIFICATION_PROTECTED");

  assert.equal(

    (await run({

      beginIntent:async()=>{

        throw Error("INTENT_FAILED");

      }

    })).state,

    "RECOVERY_REQUIRED"

  );

  assert.equal(events.includes("WRITE"),false);

  console.log("NO_WRITE_WITHOUT_INTENT");

  let attempts=0;

  assert.equal(

    (await run({

      createMetafield:async()=>{

        attempts++;

        throw Error("NETWORK_TIMEOUT");

      }

    })).state,

    "RECOVERY_REQUIRED"

  );

  assert.equal(attempts,1);

  assert.equal(events.includes("FINALIZE"),false);

  console.log("AMBIGUOUS_WRITE_NOT_RETRIED");

  assert.equal(

    (await run({

      readMetafield:async()=>({

        ...evidence,

        compareDigest:"different-digest"

      })

    })).state,

    "RECOVERY_REQUIRED"

  );

  assert.equal(events.includes("FINALIZE"),false);

  console.log("VERIFICATION_MISMATCH_PROTECTED");

  assert.equal(

    (await run({

      finalize:async()=>{

        throw Error("DATABASE_FINALIZE_FAILED");

      }

    })).state,

    "RECOVERY_REQUIRED"

  );

  console.log("FINALIZATION_FAILURE_RECOVERABLE");

  let lockChecks=0;

  assert.equal(

    (await run({

      assertLockHeld:async()=>{

        lockChecks++;

        if(lockChecks>=3){

          throw Error("LOCK_LOST");

        }

      }

    })).state,

    "RECOVERY_PENDING"

  );

  assert.equal(events.includes("WRITE"),false);

  console.log("LOCK_LOSS_BEFORE_WRITE_PROTECTED");

  console.log("V4734F_EXECUTOR_TESTS_PASSED");

}

main().catch(error=>{

  console.error(error);

  process.exitCode=1;

});
