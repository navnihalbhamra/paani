import { createPolar, webhooks } from "@polar-sh/sdk/2026-10";
import { Webhook } from "standardwebhooks";
import test from "node:test";
import assert from "node:assert/strict";
import { createCheckout, receipt } from "./api/_lib/payment.js";
const user = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "tester@example.com",
};
const productId = "22222222-2222-4222-8222-222222222222";
const app = "https://example.com/paani/";
const secret = "polar_whs_test_only";
const payload = {
  id: crypto.randomUUID(),
  checkout_id: crypto.randomUUID(),
  status: "paid",
  paid: true,
  subtotal_amount: 100,
  total_amount: 110,
  tax_amount: 10,
  discount_amount: 0,
  refunded_amount: 0,
  billing_reason: "purchase",
  currency: "usd",
  product_id: productId,
  subscription_id: null,
  customer: { external_id: user.id },
  metadata: { paani_user_id: user.id },
};
function send(overrides = {}, type = "order.paid", age = 0, tamper = false) {
  const raw = JSON.stringify({
    type,
    timestamp: new Date().toISOString(),
    data: { ...payload, ...overrides },
  });
  const id = crypto.randomUUID(),
    date = new Date(Date.now() - age);
  const headers = new Headers({
    "webhook-id": id,
    "webhook-timestamp": String(Math.floor(+date / 1000)),
    "webhook-signature": new Webhook(
      Buffer.from(secret).toString("base64"),
    ).sign(id, date, raw),
  });
  return receipt(
    webhooks,
    raw + (tamper ? " " : ""),
    headers,
    secret,
    productId,
  );
}
test("Polar SDK sandbox sends only one fixed USD product for the authenticated user", async (t) => {
  const product = {
    id: productId,
    is_archived: false,
    is_recurring: false,
    prices: [
      { amount_type: "fixed", price_amount: 100, price_currency: "usd" },
    ],
  };
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const req = new Request(url, options);
    assert.equal(new URL(req.url).hostname, "sandbox-api.polar.sh");
    if (req.method === "GET") return Response.json(product);
    calls++;
    const data = await req.json();
    assert.equal(data.customer_email, calls === 1 ? user.email : undefined);
    assert.deepEqual(data.products, [productId]);
    assert.equal(data.allow_discount_codes, false);
    assert.equal(data.external_customer_id, user.id);
    assert.equal(data.metadata.paani_user_id, user.id);
    assert.equal(data.success_url, app + "?paid=1");
    return Response.json({ url: "https://sandbox.polar.sh/example" });
  });
  const polar = createPolar({ accessToken: "test", environment: "sandbox" });
  const create = () => createCheckout(polar, productId, user, app);
  assert.equal((await create()).url, "https://sandbox.polar.sh/example");
  await createCheckout(polar, productId, { id: user.id }, app);
  product.is_recurring = true;
  await assert.rejects(create);
  product.is_recurring = false;
  product.prices[0].price_amount = 101;
  await assert.rejects(create);
  assert.equal(calls, 2);
});
test("signed Polar order grants the correct account, including when tax is added", async () => {
  assert.deepEqual(await send(), {
    user_id: user.id,
    session_id: payload.checkout_id,
  });
  const clerkId = "user_3NYaxHQjD6z87Y3bq0mVkdhkUZH";
  assert.deepEqual(
    await send({
      customer: { external_id: clerkId },
      metadata: { paani_user_id: clerkId },
    }),
    { user_id: clerkId, session_id: payload.checkout_id },
  );
  for (const override of [
    { customer: {} },
    { metadata: {} },
    { product_id: "other" },
    { subscription_id: "sub" },
    { currency: "eur" },
    { paid: false },
    { discount_amount: 1 },
    { subtotal_amount: 99 },
    { refunded_amount: 100 },
  ])
    assert.equal(await send(override), undefined);
  assert.equal(await send({}, "order.created"), undefined);
});
test("invalid or stale Polar signatures are rejected", async () => {
  await assert.rejects(
    send({}, "order.paid", 0, true),
    webhooks.PolarWebhookVerificationError,
  );
  await assert.rejects(
    send({}, "order.paid", 600000),
    webhooks.PolarWebhookVerificationError,
  );
});
