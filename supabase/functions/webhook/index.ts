import { webhooks } from "npm:@polar-sh/sdk@1.6.0/2026-10";
import { setup, required } from "../_shared/setup.ts";
import { receipt } from "../_shared/payment.js";
Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const { db, prefix, productId, environment } = setup();
  const secret = required(prefix + "WEBHOOK_SECRET");
  try {
    const record = await receipt(
      webhooks,
      await req.text(),
      req.headers,
      secret,
      productId,
    );
    if (!record) return new Response(null, { status: 202 });
    const sandbox = environment === "sandbox";
    if (sandbox && record.user_id !== required("POLAR_SANDBOX_USER_ID"))
      return new Response(null, { status: 403 });
    const { error } = await db
      .from(sandbox ? "sandbox_receipts" : "purchases")
      .upsert(record, {
        onConflict: sandbox ? "session_id" : "user_id",
        ignoreDuplicates: true,
      });
    return new Response(null, { status: error ? 500 : 204 });
  } catch (e) {
    if (e instanceof webhooks.PolarWebhookVerificationError)
      return new Response(null, { status: 403 });
    if (e instanceof webhooks.PolarWebhookUnknownTypeError)
      return new Response(null, { status: 202 });
    return new Response(null, {
      status: e instanceof webhooks.PolarWebhookError ? 400 : 500,
    });
  }
});
