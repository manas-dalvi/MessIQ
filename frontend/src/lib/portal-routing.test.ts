import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { detectPortal, type PortalHeaderLike } from "./portal.ts";

function mockRequest(host: string, forwardedHost?: string): PortalHeaderLike {
  return {
    headers: {
      get(name: string) {
        const lower = name.toLowerCase();
        if (lower === "x-forwarded-host") return forwardedHost ?? null;
        if (lower === "host") return host;
        return null;
      },
    },
  };
}

describe("portal detection & routing", () => {
  test("detects admin portal on port 3000", () => {
    const req = mockRequest("localhost:3000");
    assert.equal(detectPortal(req, {}), "admin");
  });

  test("detects mess portal on port 3001", () => {
    const req = mockRequest("localhost:3001");
    assert.equal(detectPortal(req, {}), "mess");
  });

  test("detects student portal on port 3002", () => {
    const req = mockRequest("localhost:3002");
    assert.equal(detectPortal(req, {}), "student");
  });

  test("detects portal from x-forwarded-host header", () => {
    const req = mockRequest("internal-proxy", "messiq.student.example:3002");
    assert.equal(detectPortal(req, {}), "student");
  });

  test("prioritizes explicit PORTAL_TYPE environment variable over host port", () => {
    const req = mockRequest("localhost:3002");
    assert.equal(detectPortal(req, { PORTAL_TYPE: "admin" }), "admin");
  });

  test("prioritizes NEXT_PUBLIC_PORTAL environment variable over host port", () => {
    const req = mockRequest("localhost:3000");
    assert.equal(detectPortal(req, { NEXT_PUBLIC_PORTAL: "mess" }), "mess");
  });

  test("defaults to admin portal for unrecognized host port without env", () => {
    const req = mockRequest("localhost:8080");
    assert.equal(detectPortal(req, {}), "admin");
  });
});
