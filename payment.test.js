import Stripe from "stripe";
import { receipt } from "./supabase/functions/_shared/payment.js";
import test from "node:test";
import assert from "node:assert/strict";
test("webhook requires a valid signature, test event, expected price, amount and paid status", async () => {
  const stripe = new Stripe("sk_test_dummy");
  stripe.checkout.sessions.listLineItems = async () => ({
    data: [{ quantity: 1, price: { id: "price_test" } }],
  });
  const secret = "whsec_local";
  const check = (
    overrides = {},
    price = "price_test",
    tamper = false,
    live = false,
  ) => {
    const payload = JSON.stringify({
      type: "checkout.session.completed",
      livemode: live,
      data: {
        object: {
          id: "cs_sample",
          mode: "payment",
          payment_status: "paid",
          amount_total: 100,
          currency: "usd",
          client_reference_id: "user",
          ...overrides,
        },
      },
    });
    const sig = stripe.webhooks.generateTestHeaderString({ payload, secret });
    return receipt(stripe, payload + (tamper ? " " : ""), sig, secret, price);
  };
  assert.deepEqual(await check(), { session_id: "cs_sample", user_id: "user" });
  await assert.rejects(check({}, undefined, true));
  assert.equal(await check({ amount_total: 99 }), undefined);
  assert.equal(await check({ payment_status: "unpaid" }), undefined);
  assert.equal(await check({}, "wrong"), undefined);
  assert.equal(await check({}, undefined, false, true), undefined);
});
