import { createClient } from "npm:@supabase/supabase-js@2.120.1";
export function required(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw Error("Missing " + name);
  return value;
}
export function setup() {
  const environment = required("POLAR_ENVIRONMENT");
  if (environment !== "sandbox" && environment !== "production")
    throw Error("Unknown Polar environment");
  const prefix =
    environment === "sandbox" ? "POLAR_SANDBOX_" : "POLAR_PRODUCTION_";
  const productId = required(prefix + "PRODUCT_ID");
  const db = createClient(
    required("SUPABASE_URL"),
    required("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  return {
    db,
    environment: environment as "sandbox" | "production",
    productId,
    prefix,
  };
}
