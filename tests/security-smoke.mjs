import assert from "node:assert/strict";
import test from "node:test";

/**
 * Deterministic OWASP API Security Top 10 (2023) smoke tests for HisaabGuard.
 * Run against local dev or production:
 *   TEST_BASE_URL=http://localhost:3000 npm test
 *
 * NOTE: Intentionally avoids flooding external Sarvam APIs (credits protected).
 */
const BASE = (process.env.TEST_BASE_URL || "http://localhost:3000").replace(/\/$/, "");

function cookieFrom(res) {
  const raw = res.headers.get("set-cookie") || "";
  const m = raw.match(/hg_workspace_id=[^;]+/);
  return m ? m[0] : "";
}

test("API8: security headers present and /api/health hides secrets", async () => {
  const res = await fetch(`${BASE}/api/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("x-frame-options"), "DENY");
  assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(typeof body.sarvamConfigured, "boolean");
  assert.equal(JSON.stringify(body).includes("sb_secret_"), false);
  assert.equal(JSON.stringify(body).includes("SARVAM_API_KEY"), false);
});

test("API3: mass-assignment rejected on POST /api/transactions", async () => {
  const res = await fetch(`${BASE}/api/transactions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      merchant: "Test Chai",
      amountInr: 20,
      category: "Chai & Snacks",
      paymentMode: "upi",
      workspaceId: "00000000-0000-4000-8000-000000000001",
      source: "voice",
    }),
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.code, "VALIDATION_ERROR");
});

test("API1 (BOLA): workspace B cannot delete workspace A's transaction", async () => {
  const createA = await fetch(`${BASE}/api/transactions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      merchant: "BOLA Guard Test",
      amountInr: 15,
      category: "Other",
      paymentMode: "upi",
    }),
  });
  assert.equal(createA.status, 201);
  const cookieA = cookieFrom(createA);
  assert.ok(cookieA, "Workspace A should receive hg_workspace_id cookie");
  const created = await createA.json();
  const txId = created.transaction.id;

  // Workspace B tries to delete A's transaction ID
  const deleteB = await fetch(`${BASE}/api/transactions?id=${txId}`, {
    method: "DELETE",
  });
  assert.equal(deleteB.status, 404);

  // Clean up with Workspace A's own cookie
  const deleteA = await fetch(`${BASE}/api/transactions?id=${txId}`, {
    method: "DELETE",
    headers: { Cookie: cookieA },
  });
  assert.equal(deleteA.status, 200);
});

test("API3/validation: impulse-check rejects negative amount and extra keys", async () => {
  const res = await fetch(`${BASE}/api/impulse-check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      itemName: "Bad Item",
      amountInr: -100,
      category: "Shopping",
      admin: true,
    }),
  });
  assert.equal(res.status, 400);
});

test("API8: receipt-scan rejects spoofed PNG magic bytes before calling Document AI", async () => {
  const form = new FormData();
  form.append(
    "file",
    new File([new TextEncoder().encode("MZ-fake-executable-payload")], "bill.png", {
      type: "image/png",
    }),
  );
  const res = await fetch(`${BASE}/api/receipt-scan`, {
    method: "POST",
    body: form,
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.code, "UNSUPPORTED_FILE_TYPE");
});

test("API8: receipt-scan rejects malformed jobId query", async () => {
  const res = await fetch(`${BASE}/api/receipt-scan?jobId=../../etc/passwd`);
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.code, "INVALID_JOB_ID");
});

test("API4: transactions rejects oversized JSON body (>8 KB)", async () => {
  const hugeNote = "x".repeat(12_000);
  const res = await fetch(`${BASE}/api/transactions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      merchant: "Huge",
      amountInr: 10,
      category: "Other",
      note: hugeNote,
    }),
  });
  assert.equal(res.status, 413);
});

test("API3: weekly-briefing rejects unsupported language and extra keys", async () => {
  const res = await fetch(`${BASE}/api/weekly-briefing`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ language: "xx-XX", persona: "strict_dad", force: true }),
  });
  assert.equal(res.status, 400);
});

test("PapaPay API3: courtroom rejects mass-assignment and invalid persona", async () => {
  const res = await fetch(`${BASE}/api/courtroom`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      itemName: "Bad",
      amountInr: 500,
      category: "Shopping",
      persona: "evil_hacker",
      verdict: "approved",
    }),
  });
  assert.equal(res.status, 400);
});

test("PapaPay API1/API3: courtroom/turn rejects unknown sessionId and extra keys", async () => {
  const res = await fetch(`${BASE}/api/courtroom/turn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId: "00000000-0000-4000-8000-000000000099",
      excuseText: "pls approve",
    }),
  });
  assert.equal(res.status, 404);
});

test("PapaPay API8: xray rejects spoofed PNG magic bytes and malformed jobId", async () => {
  const form = new FormData();
  form.append(
    "file",
    new File([new TextEncoder().encode("not-an-image")], "cart.png", { type: "image/png" }),
  );
  const res1 = await fetch(`${BASE}/api/xray`, { method: "POST", body: form });
  assert.equal(res1.status, 400);
  const res2 = await fetch(`${BASE}/api/xray?jobId=../../etc/passwd`);
  assert.equal(res2.status, 400);
});

test("PapaPay API3: xray EMI rejects extra keys and negative price", async () => {
  const res = await fetch(`${BASE}/api/xray`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Fake EMI",
      stickerPriceInr: -500,
      tenureMonths: 6,
      overrideApr: 0,
    }),
  });
  assert.equal(res.status, 400);
});

test("PakkaLu API8: shortcut-roast rejects spoofed raw binary bytes before calling Document AI", async () => {
  const res = await fetch(`${BASE}/api/shortcut-roast?persona=strict_dad&language=hi-IN`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: new TextEncoder().encode("MZ-fake-non-image-payload"),
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.code, "UNSUPPORTED_FILE_TYPE");
});
