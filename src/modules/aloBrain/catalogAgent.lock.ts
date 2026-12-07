import { db } from "../../database/db.js";

const LOCK_NAMESPACE = 4732;
const LOCK_RESOURCE = 901;

export async function acquireCatalogLock():
Promise<(() => Promise<void>) | null> {

  const client = await db.connect();

  try {

    const result = await client.query(
      `SELECT pg_try_advisory_lock(
        $1::integer,
        $2::integer
      ) AS acquired`,
      [LOCK_NAMESPACE, LOCK_RESOURCE]
    );

    if (result.rows[0]?.acquired !== true) {

      client.release();

      return null;

    }

  } catch (error) {

    client.release(true);

    throw error;

  }

  let released = false;

  return async () => {

    if (released) return;

    released = true;

    try {

      const result = await client.query(
        `SELECT pg_advisory_unlock(
          $1::integer,
          $2::integer
        ) AS released`,
        [LOCK_NAMESPACE, LOCK_RESOURCE]
      );

      if (result.rows[0]?.released !== true) {

        throw Error("CATALOG_LOCK_RELEASE_FAILED");

      }

      client.release();

    } catch (error) {

      client.release(true);

      throw error;

    }

  };

}
