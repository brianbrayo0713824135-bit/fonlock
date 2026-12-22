import assert from "node:assert/strict";
import test from "node:test";
import { readBoundedJson } from "../lib/request-body";

test("bounded JSON reader parses valid request JSON", async () => {
  const request = new Request("https://example.test/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: '{"email":"customer@example.com"}',
  });

  assert.deepEqual(await readBoundedJson(request), {
    kind: "ok",
    value: { email: "customer@example.com" },
  });
});

test("bounded JSON reader rejects malformed JSON", async () => {
  const request = new Request("https://example.test/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: '{"email":',
  });

  assert.deepEqual(await readBoundedJson(request), { kind: "invalid" });
});

test("bounded JSON reader rejects empty and oversized bodies", async () => {
  const empty = new Request("https://example.test/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
  });
  assert.deepEqual(await readBoundedJson(empty), { kind: "invalid" });

  const oversized = new Request("https://example.test/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ value: "x".repeat(20) }),
  });
  assert.deepEqual(await readBoundedJson(oversized, 20), { kind: "too-large" });
});
