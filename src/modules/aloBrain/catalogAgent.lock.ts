import { db } from "../../database/db.js";

const LOCK_NAMESPACE = 4732;
const LOCK_RESOURCE = 901;

export type CatalogLockRelease =
  (() => Promise<void>) & {
    assertHeld: () => Promise<void>;
  };

export async function acquireCatalogLock():
Promise<CatalogLockRelease | null> {

  const client = await db.connect();

  let lost = false;
  let released = false;

  const onError = () => {

    lost = true;

    console.error(JSON.stringify({

      component: "ALO_BRAIN_CATALOG",

      event: "LOCK_CONNECTION_LOST",

      version: "V4734A"

    }));

  };

  client.on("error", onError);

  function dispose(destroy: boolean) {

    if (released) return;

    released = true;

    client.removeListener("error", onError);

    client.release(destroy);

  }

  try {

    const result = await client.query(

      `SELECT pg_try_advisory_lock(
        $1::integer,
        $2::integer
      ) AS acquired`,

      [LOCK_NAMESPACE, LOCK_RESOURCE]

    );

    if (lost) {

      throw Error("CATALOG_LOCK_CONNECTION_LOST");

    }

    if (result.rows[0]?.acquired !== true) {

      dispose(false);

      return null;

    }

  } catch (error) {

    dispose(true);

    throw error;

  }

  async function assertHeld() {

    if (lost || released) {

      throw Error("CATALOG_LOCK_NOT_HELD");

    }

    try {

      const result = await client.query(

        `SELECT EXISTS (

          SELECT 1

          FROM pg_locks

          WHERE locktype = 'advisory'

            AND pid = pg_backend_pid()

            AND classid = $1::oid

            AND objid = $2::oid

            AND objsubid = 2

            AND mode = 'ExclusiveLock'

            AND granted

        ) AS held`,

        [LOCK_NAMESPACE, LOCK_RESOURCE]

      );

      if (lost || result.rows[0]?.held !== true) {

        throw Error("CATALOG_LOCK_NOT_HELD");

      }

    } catch (error) {

      lost = true;

      throw error;

    }

  }

  const release = async () => {

    if (released) return;

    if (lost) {

      dispose(true);

      throw Error("CATALOG_LOCK_CONNECTION_LOST");

    }

    try {

      const result = await client.query(

        `SELECT pg_advisory_unlock(
          $1::integer,
          $2::integer
        ) AS released`,

        [LOCK_NAMESPACE, LOCK_RESOURCE]

      );

      if (lost || result.rows[0]?.released !== true) {

        throw Error("CATALOG_LOCK_RELEASE_FAILED");

      }

      dispose(false);

    } catch (error) {

      dispose(true);

      throw error;

    }

  };

  return Object.assign(release, {

    assertHeld

  });

}
