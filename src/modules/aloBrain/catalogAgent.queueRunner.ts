import { db } from "../../database/db.js";

import {

  executorEnabled,

  executeAssignment

} from "./catalogAgent.executor.js";

import {
  acquireCatalogLock
} from "./catalogAgent.lock.js";

import {

  createQueueExecution,

  readPendingJobs

} from "./catalogAgent.queueExecution.js";

import {
  revalidateAssignment
} from "./catalogAgent.freshProduct.js";

import {

  createSubcategoryMetafield,

  readSubcategoryEvidence

} from "./catalogAgent.shopifyWrite.js";

export async function runCatalogQueueOnce(
  existingAssertHeld?: () => Promise<void>
){

  if(!executorEnabled()){

    return {

      enabled:false,

      processed:0,

      verified:0,

      errors:0

    };

  }

  const lock = existingAssertHeld
    ? Object.assign(
        async () => {},
        {assertHeld:existingAssertHeld}
      )
    : await acquireCatalogLock();

  if(!lock){

    return {

      enabled:true,

      processed:0,

      verified:0,

      errors:0,

      skipped:"LOCK_BUSY"

    };

  }

  let processed=0;
  let verified=0;
  let errors=0;

  try{

    await lock.assertHeld();

    const unresolved=await db.query(`
      SELECT COUNT(*)::integer AS count
      FROM alo_brain_catalog_queue
      WHERE state IN (
        'RECOVERY_REQUIRED',
        'VALIDATING',
        'APPLYING'
      )
    `);

    if(unresolved.rows[0].count>0){
      return {
        enabled:true,
        processed:0,
        verified:0,
        errors:0,
        skipped:"UNRESOLVED_QUEUE_STATE"
      };
    }

    const jobs=await readPendingJobs();

    for(const job of jobs){

      if(!executorEnabled())break;

      await lock.assertHeld();

      const queue=createQueueExecution(

        job,

        lock.assertHeld

      );

      const result=await executeAssignment(

        job,

        {

          enabled:executorEnabled,

          assertLockHeld:lock.assertHeld,

          claim:()=>queue.claim(),

          revalidate:revalidateAssignment,

          beginIntent:()=>queue.beginIntent(),

          createMetafield:async()=>{

            await queue.assertApplying();

            // Recheck the product once more
            // after persisting the intent.

            const current=
              await revalidateAssignment(job);

            if(

              !current

              || current.id!==job.operation.id

              || current.coreId!==job.operation.coreId

              || current.title!==job.operation.title

              || current.collection!==job.operation.collection

              || current.subcategory!==job.operation.subcategory

              || current.reason!==job.operation.reason

              || Date.parse(current.expectedUpdatedAt) !==
                Date.parse(job.operation.expectedUpdatedAt)

            ){

              throw Error(
                "FINAL_LIVE_VALIDATION_CHANGED"
              );

            }

            await queue.assertApplying();

            return createSubcategoryMetafield(

              job.operation,

              queue.assertApplying

            );

          },

          readMetafield:()=>

            readSubcategoryEvidence(
              job.operation.id
            ),

          finalize:(_,evidence)=>

            queue.finalize(evidence),

          block:(_,reason)=>

            queue.block(reason),

          recovery:(_,reason)=>

            queue.recovery(reason)

        }

      );

      processed++;

      if(result.state==="VERIFIED"){

        verified++;

      }

      console.log(JSON.stringify({

        component:"ALO_BRAIN_CATALOG",

        event:"QUEUE_EXECUTION_RESULT",

        version:"V4734G",

        ...result

      }));

      if([

        "RECOVERY_REQUIRED",

        "RECOVERY_PENDING",

        "FAILED"

      ].includes(result.state)){

        errors++;

        break;

      }

    }

    await lock.assertHeld();

  }finally{

    await lock();

  }

  return {

    enabled:true,

    processed,

    verified,

    errors

  };

}
