import Stripe from "npm:stripe@23.3.0";
import { createClient } from "npm:@supabase/supabase-js@2.120.1";
export function setup() {
  const env = (key: string) => Deno.env.get(key) || "";
  const key = env("STRIPE_TEST_KEY"),
    price = env("STRIPE_TEST_PRICE"),
    secret = env("STRIPE_TEST_WEBHOOK_SECRET"),
    origin = env("APP_ORIGIN");
  if (
    !key.startsWith("sk_test_") ||
    !price ||
    !secret ||
    !origin ||
    env("PAYMENT_SANDBOX") !== "enabled"
  )
    throw Error("Test checkout disabled");
  return {
    stripe: new Stripe(key),
    price,
    secret,
    origin,
    db: createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY")),
  };
}
