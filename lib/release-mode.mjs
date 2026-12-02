// Public pre-launch and payment-provider enablement are independent gates.
// Invalid/omitted production release configuration must never open ordering.
export function newCustomerOrdersEnabled(env = process.env) {
  const mode = env.WARKOST_RELEASE_MODE || "";
  if (mode === "prelaunch") return false;
  if (mode && mode !== "live") return false;
  if (env.DEPLOYMENT_ENV === "production")
    return mode === "live" && env.CUSTOMER_ORDERING_ENABLED === "true";
  return true;
}

export function prelaunchConfigurationErrors(env = process.env) {
  if (env.WARKOST_RELEASE_MODE !== "prelaunch") return [];
  const errors = [];
  if (env.CUSTOMER_ORDERING_ENABLED !== "false")
    errors.push("CUSTOMER_ORDERING_ENABLED harus false pada pre-launch");
  // The public production-hosted app never borrows Sandbox credentials/data.
  // A separate approved isolated-uat process handles genuine Sandbox UAT.
  if (env.DEPLOYMENT_ENV === "production") {
    for (const name of [
      "MIDTRANS_TRANSPORT_ENABLED",
      "MIDTRANS_PRODUCTION_ENABLED",
      "GEOLOCATION_EXTERNAL_ENABLED",
      "GEOLOCATION_TRUST_PROXY",
    ])
      if (env[name] !== "false")
        errors.push(`${name} harus false pada public pre-launch`);
    if (env.PAYMENT_PROVIDER_MODE !== "disabled")
      errors.push(
        "PAYMENT_PROVIDER_MODE harus disabled pada public pre-launch",
      );
    if (!env.DATABASE_URL?.startsWith("mysql://") || env.DATABASE_PATH)
      errors.push(
        "Public pre-launch wajib memakai MySQL terpisah, bukan SQLite",
      );
    for (const name of [
      "MIDTRANS_SANDBOX_SERVER_KEY",
      "MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY",
      "MIDTRANS_PRODUCTION_SERVER_KEY",
      "MIDTRANS_PRODUCTION_SIGNATURE_SECRET_KEY",
      "GEOAPIFY_API_KEY",
      "SEED_DEMO_PASSWORD",
      "STAGING_UAT_PASSWORD",
      "CUSTOMER_AUTH_FIXTURE_DIRECTORY",
      "WARKOST_MIDTRANS_FIXTURE_SETTLEMENT_FILE",
      "WARKOST_RELEASE_SECURITY_FIXTURE_FILE",
      "RELEASE_SECURITY_FIXTURE",
    ])
      if (env[name])
        errors.push(`${name} tidak boleh tersedia pada public pre-launch`);
  }
  return errors;
}
