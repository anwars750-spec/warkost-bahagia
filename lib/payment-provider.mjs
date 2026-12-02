import crypto from "node:crypto";
import { midtransConfiguration } from "./midtrans-sandbox.mjs";
import { newCustomerOrdersEnabled } from "./release-mode.mjs";

export async function midtransNewPaymentsEnabled(store) {
  if (!newCustomerOrdersEnabled()) return false;
  const row = await store.get(
    "SELECT value FROM settings WHERE `key`='midtrans_qris_new_enabled'",
  );
  return row?.value === "true";
}

export const LOCAL_QRIS_PROVIDER = "LOCAL_SIMULATION";

export function paymentProviderConfiguration() {
  const deploymentEnv = String(process.env.DEPLOYMENT_ENV || "").toLowerCase();
  const mode = String(
    process.env.PAYMENT_PROVIDER_MODE ||
      (deploymentEnv === "staging" ? "simulation" : ""),
  ).toLowerCase();
  const production = process.env.NODE_ENV === "production";
  const simulationAllowed =
    !production || deploymentEnv === "demo" || deploymentEnv === "staging";
  if (mode === "midtrans-sandbox" || mode === "midtrans-production") {
    const config = midtransConfiguration();
    return {
      available: Boolean(config),
      provider: config?.provider,
      merchantId: config?.merchantId,
      simulation: false,
      reason: "Konfigurasi atau gate Midtrans belum tersedia",
    };
  }
  if (mode === "simulation") {
    if (!simulationAllowed)
      return {
        available: false,
        provider: LOCAL_QRIS_PROVIDER,
        reason:
          "Simulasi QRIS hanya diizinkan pada environment demo, staging, atau non-production",
      };
    return {
      available: true,
      provider: LOCAL_QRIS_PROVIDER,
      simulation: true,
    };
  }
  return {
    available: false,
    provider: null,
    simulation: false,
    reason: "Provider QRIS produksi belum dikonfigurasi",
  };
}

export function createLocalQrisDescriptor(orderId, amount, expiresAt) {
  const configuration = paymentProviderConfiguration();
  if (!configuration.available || !configuration.simulation)
    throw new Error(configuration.reason || "Provider QRIS tidak tersedia");
  const transactionReference = `WB-QRIS-${orderId}-${crypto.randomUUID()}`;
  const providerReference = `SIM-${crypto.randomUUID()}`;
  return {
    provider: configuration.provider,
    providerReference,
    transactionReference,
    qrPayload: `WARKOST-LOCAL-QRIS|${transactionReference}|${amount}|${expiresAt}`,
    paymentUrl: null,
  };
}

function webhookSecret() {
  const secret = String(process.env.PAYMENT_WEBHOOK_SECRET || "");
  if (secret.length < 32)
    throw new Error("PAYMENT_WEBHOOK_SECRET minimal 32 karakter");
  return secret;
}

export function signLocalWebhook(rawBody) {
  return crypto
    .createHmac("sha256", webhookSecret())
    .update(rawBody)
    .digest("hex");
}

export function verifyProviderWebhook(rawBody, signature) {
  const configuration = paymentProviderConfiguration();
  if (!configuration.available || !configuration.simulation)
    return {
      valid: false,
      reason: configuration.reason || "Provider QRIS tidak tersedia",
    };
  if (!/^[a-f0-9]{64}$/i.test(String(signature || "")))
    return { valid: false, reason: "Signature webhook tidak valid" };
  let expected;
  try {
    expected = signLocalWebhook(rawBody);
  } catch (error) {
    return { valid: false, reason: error.message };
  }
  const valid = crypto.timingSafeEqual(
    Buffer.from(expected, "hex"),
    Buffer.from(signature, "hex"),
  );
  return valid
    ? { valid: true, provider: configuration.provider }
    : { valid: false, reason: "Signature webhook tidak valid" };
}
