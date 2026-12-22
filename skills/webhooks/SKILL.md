---
name: paytm-webhooks
description: >
  Server-to-server (S2S) webhook receiver for Paytm payment events - the source of truth that
  outlives lost browser callbacks. Covers: raw-body extraction (re-serializing breaks the
  signature), signature verification against `head.signature`, dedup on `(orderId, status)` for
  at-least-once delivery, the 200/401/5xx response contract that controls Paytm retries, and a
  reference handler stub. Load this skill when the user mentions "webhook", "S2S notification",
  "callback (server-side)", "fulfilment hook", or "signature verification" in a Paytm context.
triggers:
  - "/paytm/webhook"
  - "S2S notification"
  - "head.signature"
  - "raw body"
  - "verifySignature"
---

# Paytm S2S Webhooks

The browser callback can be lost (popup blockers, network drops, browser back button). The S2S webhook is the **source of truth** — Paytm POSTs the same payment event server-to-server, retrying until you 200.

> This skill is split across two files. `SKILL.md` (this file) gives the endpoint contract and the receiver sketch. `references/REFERENCE.md` contains the full event-type table (SALE / REFUND / SUBSCRIPTION_INIT / SUBSCRIPTION_DEBIT / SUBSCRIPTION_CANCEL / QR_PAYMENT), the canonical body shape, Paytm's retry/backoff schedule, raw-body extraction code per language (Node / Python / Spring Boot 3 / Spring legacy), the dedup pattern with TTL, the security checklist, and common failure modes — all NOT repeated here.
>
> **Do not generate any webhook receiver code until you have read `references/REFERENCE.md`.**

Reference implementation in every backend: `scripts/backend-{node,python,spring,spring-legacy}/` — copy verbatim.

---

## Endpoint contract

```
POST /paytm/webhook
Content-Type: application/json
```

Body shape:
```json
{
  "head": { "signature": "<sig>" },
  "body": {
    "mid": "...",
    "orderId": "...",
    "txnId": "...",
    "txnAmount": "...",
    "status": "TXN_SUCCESS | TXN_FAILURE | PENDING",
    "respCode": "...",
    "respMsg": "..."
  }
}
```

Status values: same as JS Checkout — `TXN_SUCCESS`, `TXN_FAILURE`, `PENDING`.

---

## Implementation rules

1. **Read the raw body bytes BEFORE any JSON parser touches them.** Re-serializing (`JSON.stringify(JSON.parse(body))`) reorders keys / strips whitespace and breaks the signature. Each backend ships a brace-walking raw-body extractor — use it.

2. **Parse with strict duplicate-key rejection.** Standard `JSON.parse` keeps the **last** value when a key appears twice. Reject the request with **400** if the payload contains duplicate object keys (especially two top-level `"body"` objects). Signature verification and fulfilment must use the **same** parsed body bytes.

3. **Verify `head.signature` against the extracted body substring** using `PaytmChecksum.verifySignature(bodyBytes, MERCHANT_KEY, headSignature)`. If verification fails, return **401** — do NOT process. Never fall back to re-serializing `parsed.body`.

4. **Dedup on `(orderId, status)` from the verified body object only.** Paytm delivers at-least-once; the same event can arrive multiple times. Maintain a small ring buffer (200 events is plenty in memory; use Redis / DB in prod). Idempotent dedup is the difference between "user charged once" and "user double-shipped".

5. **Return 200 fast on success or duplicate.** Paytm treats anything else as failure and retries. Return 5xx only for genuine processing errors you want retried.

6. **Call `fulfillOrder(event)` last.** Side-effects (DB write, queue push, email) happen after dedup. Failures here = 5xx so Paytm retries; success = 200.

---

## Sketched handler (Node/Express)

```js
// Use the shipped webhookHandler.js (strict parse + verified body bytes).
app.post("/paytm/webhook", express.json({
  verify: (req, _res, buf) => { req.rawBody = buf.toString("utf8"); },
}), async (req, res) => {
  const result = await handleWebhook({ rawBody: req.rawBody });
  res.status(result.httpStatus).json(result.detail || { ok: result.ok });
});
```

Same pattern in Python / Java in the reference backends — language-idiomatic but identical contract.

---

## Operational checklist

- Endpoint reachable from Paytm's IPs (no IP allowlist on your firewall, or add Paytm's range).
- TLS cert valid (Paytm rejects self-signed in production).
- Response time < 30s — long-running fulfillment goes to a queue, webhook returns 200 immediately.
- Logs include `orderId` + `signature_verified` + `dedup_hit` + `outcome` for every request.
- Pair with `/v3/order/status` poll for QR / link flows where webhooks aren't always pushed.

---

## When to load related skills

- **Browser callback verification** (UPPERCASE form params, sorted dict for checksum) → `js-checkout` skill.
- **Reconciling payment links** → `payment-links` skill (use `/link/fetchTransaction`, not `/v3/order/status`).
- **QR polling** → `qr-codes` skill.
