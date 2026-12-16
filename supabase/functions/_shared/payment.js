export async function receipt(stripe, raw, signature, secret, price) {
  const event = await stripe.webhooks.constructEventAsync(
    raw,
    signature,
    secret,
  );
  if (event.livemode || event.type !== "checkout.session.completed") return;
  const s = event.data.object;
  if (
    !price ||
    s.mode !== "payment" ||
    s.payment_status !== "paid" ||
    s.amount_total !== 100 ||
    s.currency !== "usd" ||
    !s.client_reference_id
  )
    return;
  const lines = await stripe.checkout.sessions.listLineItems(s.id);
  if (
    lines.data.length !== 1 ||
    lines.data[0].price.id !== price ||
    lines.data[0].quantity !== 1
  )
    return;
  return { user_id: s.client_reference_id, session_id: s.id };
}
