import { setup } from "../_shared/setup.ts";
Deno.serve(async (req) => {
  const { origin, db, stripe, price } = setup();
  const headers = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, x-client-info",
  };
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST")
    return new Response(null, { status: 405, headers });
  const {
    data: { user },
    error,
  } = await db.auth.getUser(
    req.headers.get("Authorization")?.replace(/^Bearer /, "") || "",
  );
  if (error || !user) return new Response(null, { status: 401, headers });
  for (const table of ["purchases", "user_roles"]) {
    let q = db.from(table).select("user_id").eq("user_id", user.id);
    if (table === "user_roles") q = q.eq("role", "owner");
    const { data, error } = await q;
    if (error || data.length)
      return new Response(null, { status: 409, headers });
  }
  const product = await stripe.prices.retrieve(price);
  if (
    product.livemode ||
    product.unit_amount !== 100 ||
    product.currency !== "usd" ||
    product.type !== "one_time"
  )
    throw Error("Expected a test-only one dollar price");
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      client_reference_id: user.id,
      payment_method_types: ["card"],
      line_items: [{ price, quantity: 1 }],
      success_url: origin + "/?paid=1",
      cancel_url: origin + "/",
    },
    { idempotencyKey: user.id + "-" + Math.floor(Date.now() / 600000) },
  );
  return Response.json({ url: session.url }, { headers });
});
