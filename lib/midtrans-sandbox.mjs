import crypto from "node:crypto";

export const MIDTRANS_SANDBOX = "MIDTRANS_SANDBOX";
const timeoutMs = 5_000;
const safeId = /^[A-Za-z0-9_-]{1,64}$/;
const orderId = /^WB-(?:SB|PR)-[a-f0-9-]{36}$/;
const idr = /^(0|[1-9]\d{0,14})(?:\.0+)?$/;
const statuses = new Set([
  "pending",
  "settlement",
  "expire",
  "deny",
  "cancel",
  "failure",
  "refund",
  "partial_refund",
]);

export const MIDTRANS_PRODUCTION = "MIDTRANS_PRODUCTION";
export const isMidtransProvider = (provider) =>
  [MIDTRANS_SANDBOX, MIDTRANS_PRODUCTION].includes(provider);
const secret = (v) => typeof v === "string" && /^[\x21-\x7e]{16,512}$/.test(v);
export function midtransConfiguration(env = process.env) {
  const sandbox = env.PAYMENT_PROVIDER_MODE === "midtrans-sandbox";
  const production = env.PAYMENT_PROVIDER_MODE === "midtrans-production";
  if ((!sandbox && !production) || env.MIDTRANS_TRANSPORT_ENABLED !== "true")
    return null;
  if (!env.DATABASE_URL && !env.DATABASE_PATH?.trim()) return null;
  if (env.DATABASE_URL) {
    try {
      if (new URL(env.DATABASE_URL).protocol !== "mysql:") return null;
    } catch {
      return null;
    }
  }
  if (sandbox && env.DEPLOYMENT_ENV !== "isolated-uat") return null;
  if (
    production &&
    (env.DEPLOYMENT_ENV !== "production" ||
      env.MIDTRANS_PRODUCTION_ENABLED !== "true")
  )
    return null;
  const prefix = sandbox ? "MIDTRANS_SANDBOX_" : "MIDTRANS_PRODUCTION_";
  const serverKey = env[prefix + "SERVER_KEY"];
  const signatureMode = env[prefix + "SIGNATURE_MODE"] || "signature-secret";
  if (!["signature-secret", "legacy-server-key"].includes(signatureMode))
    return null;
  const signatureKey =
    signatureMode === "signature-secret"
      ? env[prefix + "SIGNATURE_SECRET_KEY"]
      : serverKey;
  const merchantId = env[prefix + "MERCHANT_ID"];
  if (
    !secret(serverKey) ||
    !secret(signatureKey) ||
    !safeId.test(merchantId || "")
  )
    return null;
  if (signatureMode === "signature-secret" && signatureKey === serverKey)
    return null;
  if (
    production &&
    (/^SB-/.test(serverKey) ||
      serverKey === env.MIDTRANS_SANDBOX_SERVER_KEY ||
      signatureKey === env.MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY)
  )
    return null;
  return {
    serverKey,
    signatureKey,
    signatureMode,
    merchantId,
    provider: sandbox ? MIDTRANS_SANDBOX : MIDTRANS_PRODUCTION,
    environment: sandbox ? "sandbox" : "production",
    origin: sandbox
      ? "https://api.sandbox.midtrans.com"
      : "https://api.midtrans.com",
  };
}
export const midtransSandboxConfig = (env = process.env) =>
  env.PAYMENT_PROVIDER_MODE === "midtrans-sandbox"
    ? midtransConfiguration(env)
    : null;

export function midtransOrderReference(provider = MIDTRANS_SANDBOX) {
  return (
    (provider === MIDTRANS_PRODUCTION ? "WB-PR-" : "WB-SB-") +
    crypto.randomUUID()
  );
}

export function utcPaymentTime(value) {
  return typeof value === "string"
    ? Date.parse(value.replace(" ", "T") + (value.endsWith("Z") ? "" : "Z"))
    : NaN;
}

export function sqlPaymentTime(ms) {
  return new Date(ms).toISOString().slice(0, 19).replace("T", " ");
}

function settlementTime(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
  )
    return null;
  const ms = Date.parse(value.replace(" ", "T") + "+07:00");
  return Number.isFinite(ms) &&
    sqlPaymentTime(ms + 7 * 60 * 60 * 1000) === value
    ? sqlPaymentTime(ms)
    : null;
}

export function verifyMidtransSignature(data, config) {
  if (
    !data ||
    !secret(config?.signatureKey) ||
    typeof data.order_id !== "string" ||
    typeof data.status_code !== "string" ||
    typeof data.gross_amount !== "string" ||
    typeof data.signature_key !== "string" ||
    !/^[a-f0-9]{128}$/i.test(data.signature_key)
  )
    return false;
  // Midtrans signs the original strings. Payment rules are checked after authentication.
  const expected = crypto
    .createHash("sha512")
    .update(
      data.order_id +
        data.status_code +
        data.gross_amount +
        config.signatureKey,
    )
    .digest();
  return crypto.timingSafeEqual(
    expected,
    Buffer.from(data.signature_key, "hex"),
  );
}

export function readMidtransObservation(data, { statusApi = false } = {}) {
  if (
    !data ||
    typeof data.order_id !== "string" ||
    !orderId.test(data.order_id) ||
    typeof data.transaction_id !== "string" ||
    !safeId.test(data.transaction_id) ||
    typeof data.merchant_id !== "string" ||
    !safeId.test(data.merchant_id) ||
    typeof data.gross_amount !== "string" ||
    !idr.test(data.gross_amount) ||
    !statuses.has(data.transaction_status) ||
    !["200", "201", "202"].includes(data.status_code) ||
    (data.transaction_status === "pending" &&
      data.status_code !== "201" &&
      !(statusApi && data.status_code === "200")) ||
    (data.transaction_status === "settlement" && data.status_code !== "200")
  )
    return null;
  const settledAt = settlementTime(data.settlement_time);
  return {
    orderRef: data.order_id,
    transactionId: data.transaction_id,
    merchantId: data.merchant_id,
    amount: Number(data.gross_amount),
    currency: data.currency === "IDR" ? "IDR" : null,
    method: data.payment_type === "qris" ? "QRIS" : null,
    status: data.transaction_status,
    settledAt,
    accepted: data.fraud_status == null || data.fraud_status === "accept",
  };
}

export function matchesMidtransPayment(payment, observation) {
  return (
    observation.orderRef === payment.transaction_reference &&
    observation.merchantId === payment.merchant_id &&
    observation.amount === Number(payment.amount) &&
    observation.currency === "IDR" &&
    observation.method === "QRIS" &&
    observation.accepted &&
    (!payment.provider_reference ||
      observation.transactionId === payment.provider_reference)
  );
}

async function request(
  config,
  pathname,
  { fetcher = fetch, body, key, png = false } = {},
) {
  try {
    if (
      ![
        "https://api.sandbox.midtrans.com",
        "https://api.midtrans.com",
      ].includes(config.origin) ||
      (config.environment === "sandbox") !==
        (config.origin === "https://api.sandbox.midtrans.com")
    )
      return png ? null : { kind: "invalid" };
    const response = await fetcher(config.origin + pathname, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization:
          "Basic " + Buffer.from(config.serverKey + ":").toString("base64"),
        Accept: png ? "image/png" : "application/json",
        ...(body && {
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        }),
      },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "error",
      cache: "no-store",
    });
    if (png) {
      if (
        !response.ok ||
        response.headers.get("content-type")?.split(";")[0] !== "image/png"
      )
        return null;
      const reader = response.body?.getReader();
      if (!reader) return null;
      const chunks = [];
      let length = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > 512 * 1024) {
          await reader.cancel();
          return null;
        }
        chunks.push(value);
      }
      const image = Buffer.concat(chunks, length);
      return image.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
        ? image
        : null;
    }
    const reader = response.body?.getReader();
    if (!reader) return { kind: "invalid" };
    let length = 0;
    const chunks = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 64 * 1024) {
        await reader.cancel();
        return { kind: "invalid" };
      }
      chunks.push(value);
    }
    const data = JSON.parse(Buffer.concat(chunks, length).toString("utf8"));
    if (response.status === 404 || data?.status_code === "404")
      return { kind: "missing" };
    if (!response.ok || !data || (body && response.status === 202))
      return { kind: "retry" };
    if (!body && !verifyMidtransSignature(data, config))
      return { kind: "invalid" };
    const observation = readMidtransObservation(data, { statusApi: !body });
    return observation
      ? { kind: "observed", observation }
      : { kind: "invalid" };
  } catch {
    return png ? null : { kind: "retry" };
  }
}

export function getMidtransStatus(config, reference, fetcher) {
  if (!orderId.test(reference)) return { kind: "invalid" };
  return request(config, "/v2/" + reference + "/status", { fetcher });
}

export function chargeMidtrans(config, payment, fetcher) {
  const start = utcPaymentTime(payment.created_at);
  const end = utcPaymentTime(payment.expires_at);
  const amount = Number(payment.amount);
  if (
    !orderId.test(payment.transaction_reference) ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    !(end > start)
  )
    return { kind: "invalid" };
  const jakarta = sqlPaymentTime(start + 7 * 60 * 60 * 1000);
  return request(config, "/v2/charge", {
    fetcher,
    key: payment.transaction_reference,
    body: {
      payment_type: "qris",
      transaction_details: {
        order_id: payment.transaction_reference,
        gross_amount: amount,
      },
      qris: { acquirer: "gopay" },
      custom_expiry: {
        order_time: jakarta + " +0700",
        expiry_duration: (end - start) / 1000,
        unit: "second",
      },
    },
  });
}

export function getMidtransQr(config, transactionId, fetcher) {
  if (!safeId.test(transactionId)) return null;
  return request(config, "/v2/qris/" + transactionId + "/qr-code", {
    fetcher,
    png: true,
  });
}
