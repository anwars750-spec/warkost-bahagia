import test from "node:test";
import assert from "node:assert/strict";
import { createGeoapifyAutocompleteTransport } from "../lib/geoapify-autocomplete-transport.mjs";

const approved = new URL("https://api.geoapify.com/v1/geocode/autocomplete?apiKey=fixture-key");

test("Geoapify transport makes one controlled request and parses bounded JSON", async () => {
  let calls = 0;
  const signal = AbortSignal.timeout(1_000);
  const transport = createGeoapifyAutocompleteTransport(async (url, options) => {
    calls++;
    assert.equal(url.href, approved.href);
    assert.equal(options.signal, signal);
    assert.deepEqual(options.headers, { Accept: "application/json" });
    assert.equal(options.redirect, "error");
    assert.equal(options.method, "GET");
    return Response.json({ results: [] });
  });
  const result = await transport(approved, { signal });
  assert.equal(result.ok, true);
  assert.deepEqual(await result.json(), { results: [] });
  assert.equal(calls, 1);
});

test("transport does not call a different destination, endpoint or request without a key", async () => {
  const transport = createGeoapifyAutocompleteTransport(() =>
    assert.fail("Outbound request not expected"),
  );
  for (const target of [
    "http://api.geoapify.com/v1/geocode/autocomplete?apiKey=fixture",
    "https://example.test/v1/geocode/autocomplete?apiKey=fixture",
    "https://api.geoapify.com/v1/geocode/reverse?apiKey=fixture",
    "https://api.geoapify.com/v1/geocode/autocomplete",
  ]) await assert.rejects(transport(target), /tidak diizinkan/);
});

test("transport handles quota, malformed JSON and response cap without retrying", async () => {
  const cases = [
    { response: () => new Response("quota", { status: 429 }), kind: "quota" },
    { response: () => new Response("not JSON"), kind: "parse" },
    { response: () => new Response("x".repeat(64 * 1024 + 1)), kind: "size" },
  ];
  for (const { response, kind } of cases) {
    let calls = 0;
    const transport = createGeoapifyAutocompleteTransport(async () => {
      calls++;
      return response();
    });
    if (kind === "size") await assert.rejects(transport(approved), /terlalu besar/);
    else {
      const result = await transport(approved);
      if (kind === "parse") await assert.rejects(result.json(), SyntaxError);
      else assert.deepEqual(result, { ok: false });
    }
    assert.equal(calls, 1);
  }
});
