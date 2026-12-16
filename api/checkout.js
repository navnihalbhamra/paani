import { createPolar } from "@polar-sh/sdk/2026-10";
import { createCheckout } from "./_lib/payment.js";
import {
  clerkClient,
  getUserRecord,
  isUnlocked,
  requireUser,
} from "./_lib/store.js";

function required(name) {
  const value = process.env[name];
  if (!value) throw Object.assign(Error("Missing " + name), { status: 503 });
  return value;
}

export async function POST(request) {
  try {
    const userId = await requireUser(request);
    const environment = required("POLAR_ENVIRONMENT");
    if (environment !== "sandbox" && environment !== "production")
      return Response.json(
        { error: "Unknown Polar environment" },
        { status: 500 },
      );

    if (
      environment === "sandbox" &&
      process.env.POLAR_SANDBOX_USER_ID &&
      userId !== process.env.POLAR_SANDBOX_USER_ID
    )
      return Response.json({ error: "Forbidden" }, { status: 403 });

    const body = await request.json().catch(() => null);
    if (body?.environment !== environment)
      return Response.json({ error: "Environment mismatch" }, { status: 409 });

    const record = await getUserRecord(userId);
    if (isUnlocked(record))
      return Response.json({ error: "Already unlocked" }, { status: 409 });

    const prefix =
      environment === "sandbox" ? "POLAR_SANDBOX_" : "POLAR_PRODUCTION_";
    const productId = required(prefix + "PRODUCT_ID");
    const accessToken = required(prefix + "ACCESS_TOKEN");
    const appUrl = process.env.APP_URL || new URL("/", request.url).href;

    const user = await clerkClient().users.getUser(userId);
    const primary = user.emailAddresses?.find(
      (e) => e.id === user.primaryEmailAddressId,
    );
    if (!primary || primary.verification?.status !== "verified")
      return Response.json(
        { error: "Verified email required" },
        { status: 401 },
      );

    const polar = createPolar({ environment, accessToken });
    const session = await createCheckout(
      polar,
      productId,
      environment === "sandbox"
        ? { id: userId }
        : { id: userId, email: primary.emailAddress },
      appUrl,
    );
    return Response.json({ url: session.url });
  } catch (e) {
    console.error("Polar checkout failed", e?.message || e);
    return Response.json(
      { error: e?.message || "Checkout unavailable" },
      { status: e?.status || 502 },
    );
  }
}
