// Set WARKOST_DIRECT_DELIVERY_ENABLED=false in the approved deployment
// to temporarily pause new Warkost deliveries; existing orders stay intact.
export function directDeliveryEnabled(env=process.env) {
  return env.WARKOST_DIRECT_DELIVERY_ENABLED !== "false";
}
export function pickupMethodFor(type, raw) {
  if (raw == null || raw === "") return type === "PICKUP" ? "SELF" : null;
  if (type !== "PICKUP" || !["SELF","OJOL"].includes(raw)) throw new Error("Metode pickup tidak valid");
  return raw;
}
