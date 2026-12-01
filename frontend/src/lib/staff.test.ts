import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildCreateStaffPayload,
  buildUpdateStaffPayload,
  canChangeStaffRole,
  canToggleStaffStatus,
  emptyStaffForm,
  staffToFormValues,
  validateStaffForm,
} from "./staff.ts";
import type { StaffRecord } from "./types.ts";

const SAMPLE_ADMIN: StaffRecord = {
  id: 1,
  name: "Chief Admin",
  email: "admin@messiq.example.test",
  role: "admin",
  is_active: true,
  created_at: "2026-10-01T10:00:00Z",
  updated_at: "2026-10-01T10:00:00Z",
};

const SAMPLE_STAFF: StaffRecord = {
  id: 2,
  name: "Mess Supervisor",
  email: "staff1@messiq.example.test",
  role: "mess_staff",
  is_active: true,
  created_at: "2026-10-02T10:00:00Z",
  updated_at: "2026-10-02T10:00:00Z",
};

describe("validateStaffForm", () => {
  it("accepts valid create and edit staff inputs", () => {
    assert.deepEqual(
      validateStaffForm(
        {
          name: "Riya Verma",
          email: "riya@messiq.example.test",
          password: "StrongPassword!1",
          is_active: true,
        },
        "create"
      ),
      {}
    );

    assert.deepEqual(
      validateStaffForm(
        {
          ...emptyStaffForm(),
          name: "Riya Verma",
          email: "riya@messiq.example.test",
        },
        "edit"
      ),
      {}
    );
  });

  it("rejects blank name, invalid email, and short password on create", () => {
    const errors = validateStaffForm(
      {
        name: "   ",
        email: "invalid-email",
        password: "short",
        is_active: true,
      },
      "create"
    );
    assert.ok(errors.name);
    assert.ok(errors.email);
    assert.ok(errors.password);
  });
});

describe("buildCreateStaffPayload", () => {
  it("forces role to mess_staff, trims name, and lowercases email", () => {
    const payload = buildCreateStaffPayload({
      name: "  Kiran Patel  ",
      email: "  KIRAN@MessIQ.Example.Test ",
      password: "ValidPassword!123",
      is_active: false,
    });

    assert.deepEqual(payload, {
      name: "Kiran Patel",
      email: "kiran@messiq.example.test",
      password: "ValidPassword!123",
      role: "mess_staff",
      is_active: false,
    });
  });
});

describe("buildUpdateStaffPayload", () => {
  it("returns null when no profile fields changed", () => {
    const form = staffToFormValues(SAMPLE_STAFF);
    assert.equal(form.password, "");
    assert.equal(buildUpdateStaffPayload(SAMPLE_STAFF, form), null);
  });

  it("includes only modified name/email fields and excludes password/role", () => {
    const form = {
      ...staffToFormValues(SAMPLE_STAFF),
      name: "Updated Supervisor",
    };
    const payload = buildUpdateStaffPayload(SAMPLE_STAFF, form);
    assert.deepEqual(payload, { name: "Updated Supervisor" });
  });
});

describe("admin self-protection guards", () => {
  it("prevents an admin from deactivating or demoting their own account", () => {
    assert.equal(canToggleStaffStatus(SAMPLE_ADMIN, 1).allowed, false);
    assert.equal(canToggleStaffStatus(SAMPLE_STAFF, 1).allowed, true);

    assert.equal(canChangeStaffRole(SAMPLE_ADMIN, "mess_staff", 1).allowed, false);
    assert.equal(canChangeStaffRole(SAMPLE_STAFF, "admin", 1).allowed, true);
  });
});
