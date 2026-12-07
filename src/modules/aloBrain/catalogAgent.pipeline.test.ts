import assert from "node:assert/strict";

import {
  buildAssignmentPlan
} from "./catalogAgent.assignment.js";

import {
  operationKey
} from "./catalogAgent.queuePolicy.js";

import {
  executeAssignment,
  createMetafieldInput,
  type ExecutorDependencies,
  type WriteEvidence
} from "./catalogAgent.executor.js";

import type {
  ShopifyRow,
  CoreRow
} from "./catalogAgent.adapter.js";

async function main(){

  const product:ShopifyRow={
    id:"gid://shopify/Product/999999001",
    title:"HATA RAMUNE STRAWBERRY 200ML",
    handle:"neutral-pipeline-test",
    vendor:"Hata",
    productType:"Softdrinks",
    status:"ACTIVE",
    totalInventory:20,
    updatedAt:"2026-12-01T10:00:00Z",
    description:"",
    tags:[],
    featuredImage:{
      url:"https://example.invalid/test.png"
    },
    age:{value:"NONE"},
    subcategory:null,
    publishedOnPublication:true,
    collections:{
      nodes:[{handle:"drinks"}],
      pageInfo:{hasNextPage:false}
    }
  };

  const core:CoreRow={
    id:"999999001",
    shopify_product_id:"999999001",
    age_requirement:"NONE",
    age_requirement_reviewed_at:
      "2026-12-01T10:00:00Z"
  };

  const plan=buildAssignmentPlan(
    [product],[core],[]
  );

  assert.equal(plan.operations.length,1);

  const operation=plan.operations[0];

  const job={
    queueId:"1",
    operationKey:operationKey(operation),
    operation
  };

  console.log("PASS | PRODUCT_TO_QUEUE");

  let writes=0;
  let state="PENDING";
  let enabled=true;

  let stored:WriteEvidence|null=null;

  const trace:string[]=[];

  const deps:ExecutorDependencies={

    enabled:()=>enabled,

    assertLockHeld:async()=>{},

    claim:async()=>{

      if(state!=="PENDING"){
        return false;
      }

      state="VALIDATING";
      trace.push("CLAIM");

      return true;

    },

    revalidate:async()=>{

      trace.push("VALIDATE");

      return buildAssignmentPlan(
        [product],[core],[]
      ).operations[0]??null;

    },

    beginIntent:async()=>{

      assert.equal(state,"VALIDATING");

      state="APPLYING";

      trace.push("INTENT");

    },

    createMetafield:async()=>{

      assert.equal(state,"APPLYING");

      const input=createMetafieldInput(
        operation
      );

      assert.equal(
        input.namespace,"alo"
      );

      assert.equal(
        input.key,"now_subcategory"
      );

      assert.equal(
        input.compareDigest,null
      );

      assert.equal(
        input.value,"Softdrinks"
      );

      writes++;

      stored={
        value:input.value,
        compareDigest:"synthetic-digest",
        updatedAt:"2026-12-07T15:00:00Z"
      };

      trace.push("WRITE");

      return stored;

    },

    readMetafield:async()=>{

      trace.push("READ_BACK");

      return stored;

    },

    finalize:async(_,evidence)=>{

      assert.equal(state,"APPLYING");

      assert.deepEqual(evidence,stored);

      state="VERIFIED";

      trace.push("FINALIZE");

    },

    block:async()=>{

      state="BLOCKED";

    },

    recovery:async()=>{

      state="RECOVERY_REQUIRED";

    }

  };

  const result=await executeAssignment(
    job,deps
  );

  assert.equal(result.state,"VERIFIED");
  assert.equal(state,"VERIFIED");
  assert.equal(writes,1);

  assert.deepEqual(trace,[
    "CLAIM",
    "VALIDATE",
    "INTENT",
    "WRITE",
    "READ_BACK",
    "FINALIZE"
  ]);

  console.log("PASS | FULL_PIPELINE_VERIFIED");

  const repeated=await executeAssignment(
    job,deps
  );

  assert.equal(
    repeated.state,"CLAIM_SKIPPED"
  );

  assert.equal(writes,1);

  console.log("PASS | DUPLICATE_WRITE_BLOCKED");

  const completed=buildAssignmentPlan(
    [{
      ...product,
      subcategory:{value:"Softdrinks"}
    }],
    [core],[]
  );

  assert.equal(
    completed.operations.length,0
  );

  console.log("PASS | COMPLETED_PRODUCT_PROTECTED");

  state="PENDING";

  const changed=await executeAssignment(
    job,{
      ...deps,
      revalidate:async()=>null
    }
  );

  assert.equal(changed.state,"BLOCKED");
  assert.equal(writes,1);

  console.log("PASS | CHANGED_PRODUCT_BLOCKED");

  state="PENDING";
  enabled=false;

  const disabled=await executeAssignment(
    job,deps
  );

  assert.equal(disabled.state,"DISABLED");
  assert.equal(writes,1);

  console.log("PASS | KILL_SWITCH_PROTECTED");

  enabled=true;
  state="PENDING";

  const mismatch=await executeAssignment(
    job,{
      ...deps,
      readMetafield:async()=>null
    }
  );

  assert.equal(
    mismatch.state,"RECOVERY_REQUIRED"
  );

  assert.equal(state,"RECOVERY_REQUIRED");

  assert.equal(writes,2);

  console.log("PASS | UNCERTAIN_WRITE_QUARANTINED");

  for(const age of [
    null,"AGE_16","AGE_18"
  ]){

    const excluded=buildAssignmentPlan(
      [{
        ...product,
        age:age===null?null:{value:age}
      }],
      [core],[]
    );

    assert.equal(
      excluded.operations.length,0
    );

  }

  console.log("PASS | AGE_BOUNDARIES");

  console.log("REAL_SHOPIFY_WRITES=0");

  console.log("V4739C_PIPELINE_TESTS_PASSED");

}

main().catch(error=>{

  console.error(error);

  process.exitCode=1;

});
