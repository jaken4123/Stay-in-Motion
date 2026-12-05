// Run: npx tsx --test supabase/functions/morning-boost/webpush.test.ts
// Decrypts with an independent receiver built on node:crypto (what a phone does)
// to prove the sender's encryption and signature are correct.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as nc from "node:crypto";
import { BOOST_LINES, boostMessage, buildPushRequest, fromB64url, generateVapidKeys, isKnownPushEndpoint, b64url } from "./webpush.ts";

function receiver() {
  const ecdh = nc.createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = nc.randomBytes(16);
  return { ecdh, auth, p256dh: b64url(new Uint8Array(ecdh.getPublicKey())), authB64: b64url(new Uint8Array(auth)) };
}

function hkdf(salt: Buffer, ikm: Buffer, info: Buffer, len: number) {
  return Buffer.from(nc.hkdfSync("sha256", ikm, salt, info, len));
}

function decrypt(body: Uint8Array, r: ReturnType<typeof receiver>) {
  const buf = Buffer.from(body);
  const salt = buf.subarray(0, 16);
  const rs = buf.readUInt32BE(16);
  const idlen = buf[20];
  const asPublic = buf.subarray(21, 21 + idlen);
  const ct = buf.subarray(21 + idlen);
  assert.equal(rs, 4096);
  const ecdhSecret = r.ecdh.computeSecret(asPublic);
  const uaPublic = r.ecdh.getPublicKey();
  const ikm = hkdf(r.auth, ecdhSecret, Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]), 32);
  const cek = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
  const d = nc.createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  assert.equal(plain[plain.length - 1], 2, "last-record delimiter");
  return plain.subarray(0, plain.length - 1).toString("utf8");
}

test("a phone can decrypt the boost and the signature verifies", async () => {
  const keys = await generateVapidKeys();
  const r = receiver();
  const msg = boostMessage(new Date("2026-12-05T13:00:00Z"));
  const { url, init } = await buildPushRequest({ endpoint: "https://web.push.apple.com/abc", p256dh: r.p256dh, auth: r.authB64 }, msg, keys, "https://stay-in-motion.vercel.app");
  assert.equal(url, "https://web.push.apple.com/abc");
  const h = init.headers as Record<string, string>;
  assert.equal(h["Content-Encoding"], "aes128gcm");
  assert.deepEqual(JSON.parse(decrypt(init.body as Uint8Array, r)), msg);

  // VAPID: ES256 JWT for the push service origin, signed by our public key
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(h.Authorization)!;
  const [hd, cl, sig] = m[1].split(".");
  const claims = JSON.parse(Buffer.from(fromB64url(cl)).toString());
  assert.equal(claims.aud, "https://web.push.apple.com");
  assert.ok(claims.exp > Date.now() / 1000 && claims.exp < Date.now() / 1000 + 24 * 3600);
  assert.equal(m[2], keys.publicKey);
  const pub = nc.createPublicKey({ key: { kty: "EC", crv: "P-256", x: keys.privateJwk.x!, y: keys.privateJwk.y! }, format: "jwk" });
  assert.ok(nc.verify("sha256", Buffer.from(`${hd}.${cl}`), { key: pub, dsaEncoding: "ieee-p1363" }, Buffer.from(fromB64url(sig))));
});

test("each message encrypts differently", async () => {
  const keys = await generateVapidKeys();
  const r = receiver();
  const a = await buildPushRequest({ endpoint: "https://fcm.googleapis.com/fcm/send/x", p256dh: r.p256dh, auth: r.authB64 }, { x: 1 }, keys, "https://a.example");
  const b = await buildPushRequest({ endpoint: "https://fcm.googleapis.com/fcm/send/x", p256dh: r.p256dh, auth: r.authB64 }, { x: 1 }, keys, "https://a.example");
  assert.notDeepEqual(a.init.body, b.init.body);
});

test("lock-screen text is generic and pressure-free", () => {
  for (const line of BOOST_LINES) {
    assert.ok(line.length < 80);
    assert.doesNotMatch(line, /jake|chaz|stephen|jordan|mi\b|miles|streak|don't miss|hurry|last chance|lazy/i);
  }
  assert.ok(BOOST_LINES.some((l) => /rest/i.test(l)), "rest is explicitly OK");
  assert.equal(boostMessage(new Date()).title, "Stay in Motion");
});

test("only real push services are accepted", () => {
  assert.ok(isKnownPushEndpoint("https://web.push.apple.com/QK"));
  assert.ok(isKnownPushEndpoint("https://fcm.googleapis.com/fcm/send/abc"));
  assert.ok(!isKnownPushEndpoint("https://evil.example/web.push.apple.com/"));
  assert.ok(!isKnownPushEndpoint("http://web.push.apple.com/x"));
});
