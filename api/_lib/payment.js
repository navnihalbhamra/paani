export async function createCheckout(
  polar,
  productId,
  user,
  appUrl,
  stage = (_step) => {},
) {
  stage("product lookup");
  const product = await polar.products.get(productId);
  const prices = product.prices.filter((price) => !price.is_archived);
  const price = prices[0];
  if (
    product.id !== productId ||
    product.is_archived ||
    product.is_recurring ||
    product.recurring_interval != null ||
    prices.length !== 1 ||
    price.amount_type !== "fixed" ||
    price.price_currency !== "usd" ||
    price.price_amount !== 100
  ) {
    stage("price validation");
    throw Error("Expected a single active one-time USD 1.00 price");
  }
  stage("checkout creation");
  return polar.checkouts.create({
    products: [productId],
    currency: "usd",
    allow_discount_codes: false,
    external_customer_id: user.id,
    customer_email: user.email,
    metadata: { paani_user_id: user.id },
    success_url: new URL("?paid=1", appUrl).href,
    return_url: appUrl,
  });
}

const VALID_ID =
  /^(?:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|user_[A-Za-z0-9]+)$/i;

export async function receipt(webhooks, raw, headers, secret, productId) {
  const event = await webhooks.validateEvent(
    raw,
    Object.fromEntries(headers),
    secret,
  );
  if (event.type !== "order.paid") return;
  const order = event.data;
  const uid = order?.customer?.external_id;
  if (
    !productId ||
    order?.product_id !== productId ||
    !order.id ||
    !order.checkout_id ||
    order.status !== "paid" ||
    order.paid !== true ||
    order.billing_reason !== "purchase" ||
    order.subscription_id != null ||
    order.currency !== "usd" ||
    order.subtotal_amount !== 100 ||
    order.discount_amount !== 0 ||
    order.total_amount < 100 ||
    !Number.isInteger(order.total_amount) ||
    order.refunded_amount !== 0 ||
    !VALID_ID.test(uid || "") ||
    order.metadata?.paani_user_id !== uid
  )
    return;
  return { user_id: uid, session_id: order.checkout_id };
}
