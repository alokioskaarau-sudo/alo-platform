import {db} from "../../database/db.js";

export async function sendAloNowAdminRequestPushV4020(
  requestId: string,
  workspace: string,
  manual: boolean
) {
  const result = await db.query<{expo_push_token:string}>(`
    SELECT DISTINCT p.expo_push_token
    FROM public.staff_push_tokens p
    JOIN public.staff_users u
      ON u.id::text = p.staff_user_id::text
    WHERE p.active = TRUE
      AND u.active = TRUE
      AND (
        u.role = 'ADMIN'
        OR (
          u.role = 'MANAGER'
          AND u.allowed_workspaces ? $1::text
        )
      )
      AND (
        $3::boolean
        OR NOT EXISTS (
          SELECT 1
          FROM public.alo_driver_profiles d
          WHERE d.staff_user_id::text = u.id::text
            AND d.approved = TRUE
            AND d.availability_status = 'ONLINE'
            AND d.last_seen_at >
                NOW() - INTERVAL '8 hours'
            AND (
              d.home_workspace = 'ONLINE'
              OR d.home_workspace = $1
            )
        )
      )
      AND EXISTS (
        SELECT 1
        FROM public.alo_now_order_requests r
        WHERE r.id = $2::uuid
          AND r.workspace = $1
          AND r.archived_at IS NULL
          AND r.status = 'PENDING_REVIEW'
      )
  `,[workspace,requestId,manual]);

  const tokens = result.rows
    .map(row => row.expo_push_token)
    .filter(token =>
      /^(ExponentPushToken|ExpoPushToken)\\[.+\\]$/.test(token)
    );

  let accepted = 0;
  let errors = 0;

  for (let i=0; i<tokens.length; i+=100) {
    const messages = tokens.slice(i,i+100).map(to => ({
      to,
      title: manual
        ? "ALO NOW · Individuelle Lieferanfrage"
        : "ALO NOW · Neuer Lieferauftrag",
      body: manual
        ? "Neue Anfrage über 12 km. Bitte Lieferpreis festlegen."
        : "Eine neue Standardlieferung wurde angefragt.",
      sound: "default",
      priority: "high",
      channelId: "orders",
      data: {
        type: "ALO_NOW_ADMIN_REQUEST",
        screen: "alo-now",
        requestId
      }
    }));

    const response = await fetch(
      "https://exp.host/--/api/v2/push/send",
      {
        method:"POST",
        headers:{
          "Content-Type":"application/json",
          Accept:"application/json"
        },
        body:JSON.stringify(messages),
        signal:AbortSignal.timeout(8000)
      }
    );

    if (!response.ok) {
      throw new Error("EXPO_ADMIN_PUSH_HTTP_"+response.status);
    }

    const data = await response.json() as {
      data?:Array<{status?:string}>
    };

    const tickets = Array.isArray(data.data)
      ? data.data : [];

    const ok = tickets.filter(x=>x.status==="ok").length;

    accepted += ok;
    errors += messages.length-ok;
  }

  return {recipients:tokens.length,accepted,errors};
}
