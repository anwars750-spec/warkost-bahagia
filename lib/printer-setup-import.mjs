import { normalizePrinterProfile } from "./printer-profile.mjs";

// An Owner-only form convenience. The file is read in the browser, never
// uploaded, never contains a pairing token, and never enables printing.
function privateIPv4(value) {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,2})(\.(0|[1-9][0-9]{0,2})){3}$/.test(value)) return false;
  const [a, b, c, d] = value.split(".").map(Number);
  if ([a,b,c,d].some(n => n > 255) || d === 0 || d === 255) return false;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}
function exactKeys(value, allowed) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).every(k => allowed.includes(k));
}
export function parsePrinterSetup(text) {
  const invalid = () => { throw new Error("Berkas profil printer tidak valid. Gunakan profil LAN yang disetujui."); };
  if (typeof text !== "string" || text.length > 16384) invalid();
  let raw;
  try { raw = JSON.parse(text); } catch { invalid(); }
  if (!exactKeys(raw, ["version", "agentPollSeconds", "admin", "kitchen"]) ||
      raw.version !== 1 || !Number.isInteger(raw.agentPollSeconds) ||
      raw.agentPollSeconds < 2 || raw.agentPollSeconds > 60) invalid();
  const device = (value, station) => {
    if (!exactKeys(value, ["host", "port", "timeoutMs", "profile"]) ||
        !privateIPv4(value.host) || !Number.isInteger(value.port) ||
        value.port < 1 || value.port > 65535 ||
        !Number.isInteger(value.timeoutMs) || value.timeoutMs < 1000 ||
        value.timeoutMs > 30000 || !value.profile) invalid();
    const profile = normalizePrinterProfile(value.profile);
    return { station, printerKey: "printer_" + station.toLowerCase(),
      enabled:false, autoPrint:false, transport:"NETWORK_AGENT",
      host:value.host, port:value.port, timeoutMs:value.timeoutMs,
      paperWidth:profile.paperWidth, copies:profile.copies, profile };
  };
  const admin = device(raw.admin, "ADMIN"), kitchen = device(raw.kitchen, "KITCHEN");
  if (admin.host === kitchen.host) invalid();
  return { agentPollSeconds:raw.agentPollSeconds, admin, kitchen };
}
