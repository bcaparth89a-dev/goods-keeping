import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import ts from "../apps/business/node_modules/typescript/lib/typescript.js";
import password from "../apps/backend/dist/utils/business-password.js";

async function loadClient(portal) {
  const source = await readFile(new URL("../apps/" + portal + "/src/lib/api-client.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return import("data:text/javascript," + encodeURIComponent(outputText));
}
const originalFetch = globalThis.fetch;
try {
  for (const [value, valid] of [
    ["", false], ["short123!", false], ["onlyletters", false],
    ["1234567890", false], ["letters   ", false], ["Example123", true],
    ["પાસવર્ડ1234", true], ["a".repeat(128) + "1", false],
  ]) {
    assert.equal(password.businessPassword.safeParse(value).success, valid);
  }

  for (const portal of ["admin", "business"]) {
    const { apiRequest } = await loadClient(portal);
    globalThis.fetch = async (_url, options) => {
      assert.equal(options.headers.get("x-portal"), portal);
      return Response.json({ success: true, data: { id: 1 } });
    };
    assert.deepEqual((await apiRequest("/probe")).data, { id: 1 });

    globalThis.fetch = async () => Response.json({ success: false, code: "DUPLICATE_EMAIL", error: "Email already registered" }, { status: 409 });
    await assert.rejects(apiRequest("/probe"), { statusCode: 409, code: "DUPLICATE_EMAIL" });

    globalThis.fetch = async () => Response.json({ success: false, error: "database-secret", code: "SERVICE_UNAVAILABLE" }, { status: 503 });
    await assert.rejects(apiRequest("/probe"), error =>
      error.statusCode === 503 && error.code === "SERVICE_UNAVAILABLE" && !error.message.includes("database-secret"));

    globalThis.fetch = async () => new Response("<html>Unexpected proxy response</html>");
    await assert.rejects(apiRequest("/probe"), { statusCode: 502 });

    globalThis.fetch = async () => { throw new TypeError("connection-secret"); };
    await assert.rejects(apiRequest("/probe"), error => error.statusCode === 0 && !error.message.includes("connection-secret"));

    globalThis.fetch = async (_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
    await assert.rejects(apiRequest("/probe", { signal: new AbortController().signal, timeoutMs: 10 }), { statusCode: 408 });
  }
} finally {
  globalThis.fetch = originalFetch;
}

const port = 5099;
const server = spawn(process.execPath, ["dist/server.js"], {
  cwd: new URL("../apps/backend/", import.meta.url),
  env: {
    ...process.env,
    NODE_ENV: "test",
    LOG_LEVEL: "fatal",
    HOST: "127.0.0.1",
    PORT: String(port),
    DATABASE_URL: "mysql://audit_user:audit_secret@127.0.0.1:1/audit_fixture",
  },
  stdio: "ignore",
});
try {
  const base = "http://127.0.0.1:" + port;
  let response;
  for (let attempt = 0; attempt < 40 && !response; attempt++) {
    response = await fetch(base + "/api/health").catch(() => undefined);
    if (!response) await new Promise(resolve => setTimeout(resolve, 150));
  }
  assert.equal(response?.status, 503);
  assert.equal((await response.json()).code, "DATABASE_UNAVAILABLE");

  const invalid = await fetch(base + "/api/auth/login", {
    method: "POST", headers: { "content-type": "application/json" }, body: '{"audit_secret":',
  });
  assert.equal(invalid.status, 400);
  const body = await invalid.json();
  assert.equal(body.code, "BAD_REQUEST");
  assert.ok(!JSON.stringify(body).includes("audit_secret"));

  const missing = await fetch(base + "/api/unknown");
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).code, "NOT_FOUND");

  const protectedRoutes = [
    "/analytics", "/sales", "/purchases", "/goods", "/contacts", "/inventory/overview",
    "/edit-entries/verification", "/party-ledger", "/balance-items", "/goods-ledger", "/carates",
    "/finance/report", "/final-accounts/trial-balance", "/inventory/flow", "/business/partners",
    "/business/setup", "/business/backup", "/business/tab-catalog", "/business/activities",
    "/business/profile", "/auth/me", "/admin/stats", "/admin/businesses", "/admin/users",
  ];
  for (const path of protectedRoutes) {
    const portal = path.startsWith("/admin") ? "admin" : "business";
    const unauthenticated = await fetch(base + "/api" + path, { headers: { "x-portal": portal } });
    assert.equal(unauthenticated.status, 401, path);
    assert.equal((await unauthenticated.json()).success, false, path);
  }
} finally {
  server.kill();
}

console.log("Passed password rules, API client failures, backend readiness, malformed JSON, missing routes and authentication checks.");
