// node supabase/functions/chat-link-preview/address.test.ts
import assert from "node:assert/strict";
import { allPublic, hostVerdict } from "./address.ts";

const refused = ["localhost", "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254",
  "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "[::1]", "::", "fe80::1", "fd00::1", "fc00::1", "ff02::1",
  "::ffff:127.0.0.1", "::ffff:7f00:1", "::127.0.0.1", "2130706433", "0x7f.0.0.1", "metadata.google.internal", "printer.local", "1.2.3"];
for (const h of refused) assert.equal(hostVerdict(h), false, h);
for (const h of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "[2606:4700::1111]"]) assert.equal(hostVerdict(h), true, h);
for (const h of ["example.com", "news.abs-cbn.com"]) assert.equal(hostVerdict(h), null, h);
assert.equal(allPublic(["93.184.216.34"]), true);
assert.equal(allPublic(["93.184.216.34", "10.0.0.5"]), false, "one private answer refuses the name");
assert.equal(allPublic([]), false, "no answer refuses");
console.log("chat-link-preview address checks passed");
