import { createPolar } from "npm:@polar-sh/sdk@1.6.0/2026-10";
import { setup, required } from "../_shared/setup.ts";
import { createCheckout } from "../_shared/payment.js";
Deno.serve(async (req) => {
  const appUrl = new URL(required("APP_URL"));
  const headers = {
    "Access-Control-Allow-Origin": appUrl.origin,
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST,OPTIONS",
  };
  const fail = (status: number) => new Response(null, { status, headers });
  if (req.method === "OPTIONS") return fail(204);
  if (req.method !== "POST") return fail(405);
  const token = req.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return fail(401);
  const { environment, prefix, db, productId } = setup();
  const {
    data: { user },
    error,
  } = await db.auth.getUser(token);
  if (error || !user || !user.email_confirmed_at) return fail(401);
  if (
    environment === "sandbox" &&
    user.id !== required("POLAR_SANDBOX_USER_ID")
  )
    return fail(403);
  // A staging UI must never redirect into a live checkout.
  const body = await req.json().catch(() => null);
  if (body?.environment !== environment) return fail(409);
  for (const table of ["purchases", "user_roles"]) {
    let query = db.from(table).select("user_id").eq("user_id", user.id);
    if (table === "user_roles") query = query.eq("role", "owner");
    const result = await query;
    if (result.error) return fail(503);
    if (result.data.length) return fail(409);
  }
  if (environment === "sandbox") {
    const receipt = await db
      .from("sandbox_receipts")
      .select("session_id")
      .eq("user_id", user.id)
      .gt("received_at", new Date(Date.now() - 3600000).toISOString());
    if (receipt.error || receipt.data.length) return fail(409);
  }
  const polar = createPolar({
    environment,
    accessToken: required(prefix + "ACCESS_TOKEN"),
  });
  let step = "initialization";
  try {
    const session = await createCheckout(
      polar,
      productId,
      // Sandbox users may use reserved addresses. Enter buyer details in Polar.
      environment === "sandbox" ? { id: user.id } : user,
      appUrl.href,
      (value: string) => {
        step = value;
      },
    );
    return Response.json({ url: session.url }, { headers });
  } catch (e) {
    const err = e as {
      name?: string;
      statusCode?: number;
      error?: { detail?: unknown };
    };
    const detail = err.error?.detail;
    const fields = Array.isArray(detail)
      ? detail.map((item) => ({ location: item.loc, type: item.type }))
      : undefined;
    console.error(
      "Polar checkout failed",
      JSON.stringify({ step, status: err.statusCode, name: err.name, fields }),
    );
    return fail(502);
  }
});
