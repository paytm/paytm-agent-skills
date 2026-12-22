import assert from "node:assert/strict";
import test from "node:test";

import { handleWebhook, extractBodyBytes } from "./webhookHandler.js";
import {
  DuplicateJsonKeyError,
  parseJsonRejectDuplicateKeys,
} from "./webhookJsonStrict.mjs";

test("parseJsonRejectDuplicateKeys rejects duplicate object keys", () => {
  assert.throws(
    () => parseJsonRejectDuplicateKeys('{"a":1,"a":2}'),
    DuplicateJsonKeyError,
  );
});

test("parseJsonRejectDuplicateKeys accepts valid JSON", () => {
  const v = parseJsonRejectDuplicateKeys('{"head":{"signature":"x"},"body":{"orderId":"1"}}');
  assert.equal(v.body.orderId, "1");
});

test("extractBodyBytes returns first body object substring", () => {
  const raw =
    '{"head":{"signature":"sig"},"body":{"orderId":"A","status":"TXN_SUCCESS"}}';
  const bytes = extractBodyBytes(raw);
  assert.equal(bytes, '{"orderId":"A","status":"TXN_SUCCESS"}');
});

test("handleWebhook rejects duplicate top-level body keys (PVULN-8158)", async () => {
  process.env.PAYTM_MERCHANT_KEY = process.env.PAYTM_MERCHANT_KEY || "dummy_key_for_test";
  const raw =
    '{"head":{"signature":"anything"},"body":{"orderId":"signed","status":"TXN_SUCCESS"},"body":{"orderId":"forged","status":"TXN_SUCCESS"}}';
  const result = await handleWebhook({ rawBody: raw });
  assert.equal(result.httpStatus, 400);
  assert.match(result.detail.error, /duplicate/i);
});