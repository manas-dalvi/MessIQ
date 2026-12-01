import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  resolveSecureCookie,
  validateCsrfOrigin,
  validateProxyPath,
} from "./security.ts";

describe("resolveSecureCookie", () => {
  it("disables Secure on HTTP localhost in development", () => {
    const req = new Request("http://localhost:3000/api/auth/login");
    assert.equal(resolveSecureCookie(req, { NODE_ENV: "development" }), false);
  });

  it("enables Secure in development when COOKIE_SECURE=true", () => {
    const req = new Request("http://localhost:3000/api/auth/login");
    assert.equal(
      resolveSecureCookie(req, { NODE_ENV: "development", COOKIE_SECURE: "true" }),
      true
    );
  });

  it("always enables Secure on HTTPS requests even if COOKIE_SECURE=false", () => {
    const req = new Request("https://admin.messiq.example/api/auth/login");
    assert.equal(
      resolveSecureCookie(req, { NODE_ENV: "development", COOKIE_SECURE: "false" }),
      true
    );

    const proxiedReq = new Request("http://internal:3000/api/auth/login", {
      headers: { "x-forwarded-proto": "https" },
    });
    assert.equal(
      resolveSecureCookie(proxiedReq, { NODE_ENV: "production", COOKIE_SECURE: "false" }),
      true
    );
  });

  it("never disables Secure in explicit production even if COOKIE_SECURE=false", () => {
    const req = new Request("http://admin.messiq.example/api/auth/login");
    assert.equal(
      resolveSecureCookie(req, { APP_ENV: "production", COOKIE_SECURE: "false" }),
      true
    );
    assert.equal(
      resolveSecureCookie(req, { VERCEL_ENV: "production", COOKIE_SECURE: "false" }),
      true
    );
    assert.equal(
      resolveSecureCookie(req, { NODE_ENV: "production", COOKIE_SECURE: "false" }),
      true
    );
  });

  it("allows HTTP 127.0.0.1 local next start unless APP_ENV=production or COOKIE_SECURE=true", () => {
    const localReq = new Request("http://127.0.0.1:3000/api/auth/login");
    assert.equal(resolveSecureCookie(localReq, { NODE_ENV: "production" }), false);
    assert.equal(
      resolveSecureCookie(localReq, { NODE_ENV: "production", COOKIE_SECURE: "true" }),
      true
    );
    assert.equal(
      resolveSecureCookie(localReq, {
        NODE_ENV: "production",
        APP_ENV: "production",
        COOKIE_SECURE: "false",
      }),
      true
    );
  });
});

describe("validateProxyPath", () => {
  it("allows all Phase 04 prefixes and legitimate nested paths", () => {
    const prefixes = [
      ["students"],
      ["staff", "12"],
      ["menu-items"],
      ["meals", "45", "menu"],
      ["attendance", "summary"],
      ["operations", "waste-report"],
      ["operations", "procurement", "summary"],
      ["feedback", "summary"],
      ["recommendations", "9"],
    ];

    for (const segments of prefixes) {
      const res = validateProxyPath(segments);
      assert.equal(res.ok, true);
      if (res.ok) {
        assert.equal(res.targetPath, segments.join("/"));
      }
    }
  });

  it("rejects non-allowlisted prefixes with 404", () => {
    for (const segments of [["auth", "login"], ["docs"], ["openapi.json"], ["health"]]) {
      const res = validateProxyPath(segments);
      assert.equal(res.ok, false);
      if (!res.ok) {
        assert.equal(res.status, 404);
      }
    }
  });

  it("rejects path traversal and malformed segments with 400", () => {
    const badInputs = [
      [],
      ["students", "..", "auth"],
      ["students", "%2e%2e", "auth"],
      ["students", "1%2f2"],
      ["students", "foo\\bar"],
      ["students", ""],
    ];

    for (const segments of badInputs) {
      const res = validateProxyPath(segments);
      assert.equal(res.ok, false);
      if (!res.ok) {
        assert.equal(res.status, 400);
      }
    }
  });
});

describe("validateCsrfOrigin", () => {
  it("allows GET requests without Origin", () => {
    const req = new Request("http://127.0.0.1:3000/api/backend/students", {
      method: "GET",
    });
    assert.deepEqual(validateCsrfOrigin(req), { ok: true });
  });

  it("allows same-origin POST/PUT/PATCH requests", () => {
    for (const method of ["POST", "PUT", "PATCH"]) {
      const req = new Request("https://admin.messiq.example/api/backend/students", {
        method,
        headers: { origin: "https://admin.messiq.example" },
      });
      assert.deepEqual(
        validateCsrfOrigin(req, { APP_ORIGIN: "https://admin.messiq.example" }),
        { ok: true }
      );
    }
  });

  it("rejects cross-origin POST requests", () => {
    const req = new Request("https://admin.messiq.example/api/auth/logout", {
      method: "POST",
      headers: { origin: "https://evil.example" },
    });
    const res = validateCsrfOrigin(req, { APP_ORIGIN: "https://admin.messiq.example" });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.status, 403);
    }
  });

  it("falls back to same-origin Referer when Origin is absent and rejects missing/foreign Referer", () => {
    const validRefererReq = new Request("http://127.0.0.1:3000/api/auth/logout", {
      method: "POST",
      headers: { referer: "http://127.0.0.1:3000/admin" },
    });
    assert.deepEqual(validateCsrfOrigin(validRefererReq, {}), { ok: true });

    const foreignRefererReq = new Request("http://127.0.0.1:3000/api/auth/logout", {
      method: "POST",
      headers: { referer: "https://attacker.example/form" },
    });
    assert.equal(validateCsrfOrigin(foreignRefererReq, {}).ok, false);

    const missingBothReq = new Request("http://127.0.0.1:3000/api/auth/logout", {
      method: "POST",
    });
    assert.equal(validateCsrfOrigin(missingBothReq, {}).ok, false);
  });

  it("fails closed in production (APP_ENV, VERCEL_ENV, NODE_ENV) when APP_ORIGIN is missing, even if Origin matches request.url/Host", () => {
    const prodEnvs = [
      { APP_ENV: "production" },
      { VERCEL_ENV: "production" },
      { NODE_ENV: "production" },
    ];

    for (const prodEnv of prodEnvs) {
      for (const method of ["POST", "PUT", "PATCH"]) {
        const req = new Request("https://spoofed.example/api/auth/login", {
          method,
          headers: {
            origin: "https://spoofed.example",
            host: "spoofed.example",
            "x-forwarded-host": "spoofed.example",
          },
        });
        const res = validateCsrfOrigin(req, prodEnv);
        assert.equal(res.ok, false);
        if (!res.ok) {
          assert.equal(res.status, 403);
        }
      }
    }
  });

  it("allows matching Origin when APP_ORIGIN or NEXT_PUBLIC_APP_ORIGIN is configured in production", () => {
    const req = new Request("https://admin.messiq.example/api/auth/login", {
      method: "POST",
      headers: { origin: "https://admin.messiq.example" },
    });
    assert.deepEqual(
      validateCsrfOrigin(req, {
        NODE_ENV: "production",
        APP_ORIGIN: "https://admin.messiq.example",
      }),
      { ok: true }
    );
    assert.deepEqual(
      validateCsrfOrigin(req, {
        NODE_ENV: "production",
        NEXT_PUBLIC_APP_ORIGIN: "https://admin.messiq.example",
      }),
      { ok: true }
    );
  });

  it("allows localhost and 127.0.0.1 interchangeably in local dev when APP_ORIGIN is unset", () => {
    const req = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { origin: "http://127.0.0.1:3000" },
    });
    assert.deepEqual(validateCsrfOrigin(req, { NODE_ENV: "development" }), { ok: true });
  });

  it("ignores X-Forwarded-Host when APP_ORIGIN is configured", () => {
    const req = new Request("https://admin.messiq.example/api/backend/students", {
      method: "POST",
      headers: {
        origin: "https://spoofed.example",
        "x-forwarded-host": "spoofed.example",
      },
    });
    const res = validateCsrfOrigin(req, { APP_ORIGIN: "https://admin.messiq.example" });
    assert.equal(res.ok, false);
  });
});
