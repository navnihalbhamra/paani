import { webhooks } from "@polar-sh/sdk/2026-10";
import { receipt } from "./_lib/payment.js";
import { getUserRecord, saveUserRecord } from "./_lib/store.js";

function required(name) {
  const value = process.env[name];
  if (!value) throw Error("Missing " + name);
  return value;
}

export async function POST(request) {
  const environment = required("POLAR_ENVIRONMENT");
  const prefix =
    environment === "sandbox" ? "POLAR_SANDBOX_" : "POLAR_PRODUCTION_";
  const productId = required(prefix + "PRODUCT_ID");
  const secret = required(prefix + "WEBHOOK_SECRET");
  try {
    const record = await receipt(
      webhooks,
      await request.text(),
      request.headers,
      secret,
      productId,
    );
    if (!record) return new Response(null, { status: 202 });
    const sandbox = environment === "sandbox";
    if (
      sandbox &&
      process.env.POLAR_SANDBOX_USER_ID &&
      record.user_id !== process.env.POLAR_SANDBOX_USER_ID
    )
      return new Response(null, { status: 403 });

    const user = await getUserRecord(record.user_id);
    if (sandbox) {
      user.sandboxReceipt = {
        session_id: record.session_id,
        received_at: new Date().toISOString(),
      };
    } else if (!user.purchase) {
      user.purchase = {
        session_id: record.session_id,
        paid_at: new Date().toISOString(),
      };
    }
    await saveUserRecord(record.user_id, user);
    return new Response(null, { status: 204 });
  } catch (e) {
    if (e instanceof webhooks.PolarWebhookVerificationError)
      return new Response(null, { status: 403 });
    if (e instanceof webhooks.PolarWebhookUnknownTypeError)
      return new Response(null, { status: 202 });
    return new Response(null, {
      status: e instanceof webhooks.PolarWebhookError ? 400 : 500,
    });
  }
}
