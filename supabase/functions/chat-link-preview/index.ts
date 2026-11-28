// A link's title and picture in the gym chat (0289).
//
// The app calls this right after sending a message that holds a link:
//   POST { messageId }
// The address is never taken from the caller: gym_chat_link_job(messageId) hands back the
// message's first link once (and marks it read), and the preview goes back with
// gym_chat_set_link. Both are service role only. Always answers 200 { ok }: a page that
// will not answer simply has no preview.
//
// Fetching an address someone typed is a server-side request forgery risk, so:
//   - http and https only, ports 80 and 443 only, no user:password@ in the address;
//   - the host's addresses are resolved first and every one must be public (no private,
//     loopback, link-local, carrier-grade NAT, multicast or reserved range, IPv4 or IPv6);
//   - at most 3 redirects, each checked again the same way;
//   - 5 seconds in all, and at most 512 KB of the page read; only HTML is parsed.
// shortcut: fetch() resolves the name again after our check (DNS rebinding could slip
// between the two); Supabase's runtime offers no way to pin the address. Upgrade if it does.
//
// The picture is not fetched here: its https address is stored and the phone loads it
// with no referrer.

import { createClient } from "npm:@supabase/supabase-js@2";
import { allPublic, hostVerdict } from "./address.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const ok = (body: Record<string, unknown> = { ok: true }, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const MAX_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 5000;
const UA = "CoreFitnessLinkPreview/1.0 (+https://corefitness-site.vercel.app)";

// ---- is an address public? (address.ts) ----------------------------------------------------

/** True only when every address the name resolves to is public. Fails closed. */
async function publicHost(host: string): Promise<boolean> {
  const quick = hostVerdict(host);
  if (quick !== null) return quick;
  const found: string[] = [];
  for (const type of ["A", "AAAA"] as const) {
    try { found.push(...(await Deno.resolveDns(host, type))); } catch { /* no record of this type */ }
  }
  return allPublic(found);
}

async function allowed(u: URL): Promise<boolean> {
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  if (u.username || u.password) return false;
  if (u.port && u.port !== "80" && u.port !== "443") return false;
  return await publicHost(u.hostname);
}

// ---- read the page ---------------------------------------------------------------------------

async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  const all = new Uint8Array(Math.min(total, MAX_BYTES));
  let at = 0;
  for (const c of chunks) {
    const part = c.subarray(0, Math.min(c.byteLength, all.byteLength - at));
    all.set(part, at);
    at += part.byteLength;
    if (at >= all.byteLength) break;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(all);
}

async function fetchPage(start: URL, signal: AbortSignal): Promise<{ html: string; final: URL } | null> {
  let u = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!(await allowed(u))) return null;
    const res = await fetch(u, {
      redirect: "manual", signal,
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml", "Accept-Language": "en" },
    });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      await res.body?.cancel();
      if (!next) return null;
      u = new URL(next, u);
      continue;
    }
    const type = (res.headers.get("content-type") ?? "").toLowerCase();
    if (!res.ok || !type.includes("html")) { await res.body?.cancel(); return null; }
    return { html: await readCapped(res), final: u };
  }
  return null;
}

// ---- parse the share tags --------------------------------------------------------------------

const unescapeHtml = (s: string) =>
  s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16) || 32))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d) || 32))
    .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function meta(html: string, key: string): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const name = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    if (name !== key) continue;
    const content = /\bcontent\s*=\s*"([^"]*)"/i.exec(tag)?.[1] ?? /\bcontent\s*=\s*'([^']*)'/i.exec(tag)?.[1];
    if (content) return unescapeHtml(content).replace(/\s+/g, " ").trim() || null;
  }
  return null;
}

const clip = (s: string | null, n: number) => (s ? (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s) : undefined);

function parsePreview(html: string, final: URL) {
  const titleTag = /<title[^>]*>([^<]{1,300})<\/title>/i.exec(html)?.[1];
  const title = meta(html, "og:title") ?? meta(html, "twitter:title") ?? (titleTag ? unescapeHtml(titleTag).trim() : null);
  const description = meta(html, "og:description") ?? meta(html, "twitter:description") ?? meta(html, "description");
  let image: string | undefined;
  const raw = meta(html, "og:image") ?? meta(html, "og:image:url") ?? meta(html, "twitter:image");
  if (raw) {
    try {
      const iu = new URL(raw, final);
      if (iu.protocol === "https:" && iu.toString().length <= 600) image = iu.toString();
    } catch { /* not an address */ }
  }
  const site = meta(html, "og:site_name") ?? final.hostname.replace(/^www\./, "");
  return { title: clip(title, 140), description: clip(description, 200), image, site: clip(site, 60) };
}

// ---- the door --------------------------------------------------------------------------------

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return ok({ error: "POST only" }, 405);
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Only a signed-in person; the message must still be fresh and unread (the job decides).
    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "");
    if (!jwt) return ok({ error: "Missing Authorization header" }, 401);
    const { data: who, error: whoErr } = await createClient(supabaseUrl, anonKey).auth.getUser(jwt);
    if (whoErr || !who?.user) return ok({ error: "Not signed in" }, 401);

    const body = await req.json().catch(() => null);
    const messageId = String(body?.messageId ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(messageId)) return ok({ ok: false });

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const { data: url, error: jobErr } = await admin.rpc("gym_chat_link_job", { p_message: messageId });
    if (jobErr || typeof url !== "string" || !url) return ok({ ok: false });

    let start: URL;
    try { start = new URL(url.replace(/[).,!?;:'"]+$/, "")); } catch { return ok({ ok: false }); }

    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const page = await fetchPage(start, signal).catch(() => null);
    if (!page) return ok({ ok: false });
    const p = parsePreview(page.html, page.final);
    if (!p.title && !p.image) return ok({ ok: false });

    const preview = Object.fromEntries(Object.entries({ url: start.toString().slice(0, 600), ...p }).filter(([, v]) => v));
    await admin.rpc("gym_chat_set_link", { p_message: messageId, p_preview: preview });
    return ok();
  } catch {
    return ok({ ok: false });
  }
});
