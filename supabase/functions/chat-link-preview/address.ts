// Which addresses the link preview may fetch: public ones only (no private, loopback,
// link-local, carrier-grade NAT, multicast, documentation or reserved range). Pure, so
// `node supabase/functions/chat-link-preview/address.test.ts` checks it without Deno.

export function v4Private(ip: string): boolean {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = p;
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) ||
    (a === 192 && b === 88 && c === 99) || (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113);
}

export function v6Private(ip: string): boolean {
  const x = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (x === "::" || x === "::1") return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x) ?? /^::(\d+\.\d+\.\d+\.\d+)$/.exec(x);
  if (mapped) return v4Private(mapped[1]);
  if (x.startsWith("::")) return true; // any other address in ::/96 (mapped in hex, compatible): refuse
  const head = parseInt(x.split(":")[0] || "0", 16);
  return (head & 0xfe00) === 0xfc00 || // unique local fc00::/7
    (head & 0xffc0) === 0xfe80 || // link-local fe80::/10
    (head & 0xff00) === 0xff00 || // multicast
    x.startsWith("64:ff9b:") || x.startsWith("2001:db8:") || x.startsWith("2002:") || x.startsWith("100::");
}

export const isV4 = (h: string) => /^\d+\.\d+\.\d+\.\d+$/.test(h);
export const isV6 = (h: string) => h.includes(":");

/** Names that are never public, before any lookup. null = look it up. */
export function hostVerdict(host: string): boolean | null {
  const h = host.replace(/^\[|\]$/g, "");
  if (!h || /^localhost$/i.test(h) || /\.(localhost|local|internal|lan|home|arpa)$/i.test(h)) return false;
  if (isV4(h)) return !v4Private(h);
  if (isV6(h)) return !v6Private(h);
  // A numeric last part makes the whole name an IPv4 address to a URL parser ("2130706433", "0x7f.0.0.1").
  if (/(^|\.)(0x[0-9a-f]*|\d+)\.?$/i.test(h)) return false;
  return null;
}

export const allPublic = (ips: string[]) => ips.length > 0 && ips.every((ip) => (isV4(ip) ? !v4Private(ip) : !v6Private(ip)));
