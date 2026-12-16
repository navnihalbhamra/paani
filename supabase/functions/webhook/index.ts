import { setup } from "../_shared/setup.ts";
import { receipt } from "../_shared/payment.js";
Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const { stripe, secret, price, db } = setup();
  try {
    const record = await receipt(
      stripe,
      await req.text(),
      req.headers.get("stripe-signature"),
      secret,
      price,
    );
    if (record) {
      const { error } = await db
        .from("purchases")
        .upsert(record, { onConflict: "user_id", ignoreDuplicates: true });
      if (error) throw error;
    }
    return new Response("ok");
  } catch (e) {
    return new Response(null, {
      status: e.type === "StripeSignatureVerificationError" ? 400 : 500,
    });
  }
});
