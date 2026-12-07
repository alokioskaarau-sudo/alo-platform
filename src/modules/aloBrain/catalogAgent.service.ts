import {
  createCatalogRuntime
} from "./catalogAgent.runtime.js";

import {
  acquireCatalogLock
} from "./catalogAgent.lock.js";

import {
  reconcileLiveCatalog
} from "./catalogAgent.reconcile.js";

const runtime = createCatalogRuntime({

  acquireLock: acquireCatalogLock,

  reconcile: reconcileLiveCatalog,

  log: event => {

    console.log(JSON.stringify(event));

  }

}, {

  mode: "SHADOW",

  intervalMs: 900000

});

export function startCatalogAgent() {

  if (
    process.env.ALO_BRAIN_CATALOG_ENABLED !== "1"
  ) {

    console.log(JSON.stringify({

      component: "ALO_BRAIN_CATALOG",

      event: "AGENT_DISABLED"

    }));

    return;

  }

  runtime.start();

}

export function stopCatalogAgent() {

  runtime.stop();

}

export function catalogAgentStatus() {

  return runtime.status();

}

export async function runCatalogAgentOnce() {

  if (
    process.env.ALO_BRAIN_CATALOG_ENABLED !== "1"
  ) {

    throw Error("CATALOG_AGENT_DISABLED");

  }

  return runtime.runOnce();

}
