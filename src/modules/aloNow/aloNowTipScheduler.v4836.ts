// ALO_NOW_V4836M_SCHEDULER

import {
  auditKnownTipsV4836
} from "./aloNowTipAudit.v4836.js";

export function tipSchedulerEnabledV4836(
  config:Record<string,string|undefined>
):boolean{

  return (
    config.ALO_NOW_TIP_AUDIT_ENABLED==="true" &&
    config.ALO_NOW_TIP_RECONCILIATION_READY==="true"
  );
}

export function tipSchedulerIntervalV4836(
  value:unknown
):number{

  if(typeof value!=="string")return 60000;

  if(!/^[0-9]+$/.test(value))return 60000;

  const seconds=Number(value);

  if(
    !Number.isSafeInteger(seconds) ||
    seconds<30 ||
    seconds>900
  ){
    return 60000;
  }

  return seconds*1000;
}

let started=false;
let stopped=true;

let timer:ReturnType<typeof setTimeout>|null=null;

export function stopTipSchedulerV4836(){

  stopped=true;

  if(timer!==null){
    clearTimeout(timer);
    timer=null;
  }
}

export function startTipSchedulerV4836():boolean{

  if(started)return false;

  if(!tipSchedulerEnabledV4836(process.env)){
    return false;
  }

  started=true;
  stopped=false;

  const interval=tipSchedulerIntervalV4836(
    process.env.ALO_NOW_TIP_AUDIT_INTERVAL_SECONDS
  );

  const schedule=(delay:number)=>{

    if(stopped)return;

    timer=setTimeout(()=>{

      timer=null;

      void tick();

    },delay);

    timer.unref();
  };

  async function tick(){

    if(stopped)return;

    if(!tipSchedulerEnabledV4836(process.env)){
      stopTipSchedulerV4836();
      return;
    }

    let nextDelay=interval;

    try{

      const report=await auditKnownTipsV4836(10);

      if(report.checked>0){

        console.log(
          "[ALO NOW TIP AUDIT]",
          JSON.stringify({
            checked:report.checked,
            confirmed:report.confirmed,
            pending:report.pending,
            recovered:report.recovered,
            changed:report.changed,
            reviewRequired:report.reviewRequired
          })
        );
      }

    }catch(error){

      const message=error instanceof Error
        ?error.message
        :"UNKNOWN_ERROR";

      if(message!=="TIP_AUDIT_ALREADY_RUNNING"){

        console.warn(
          "[ALO NOW TIP AUDIT] Retry scheduled"
        );

        nextDelay=Math.max(interval,120000);

      }

    }finally{

      if(!stopped){
        schedule(nextDelay);
      }
    }
  }

  process.once("exit",stopTipSchedulerV4836);

  // Allow the rest of the server to finish starting.
  schedule(15000);

  console.log(
    "[ALO NOW TIP AUDIT] Scheduler enabled"
  );

  return true;
}
