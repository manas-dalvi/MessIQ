import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildCreateStudentPayload,
  buildUpdateStudentPayload,
  emptyStudentForm,
  studentToFormValues,
  validateStudentForm,
} from "./students.ts";
import type { StudentRecord } from "./types.ts";

const SAMPLE_STUDENT: StudentRecord = {
  id: 101,
  student_code: "STU2026101",
  card_uid: "RFID-9999",
  name: "Aarav Sharma",
  department: "Computer Science",
  year: 2,
  email: "aarav@example.edu",
  phone: "9876543210",
  is_active: true,
  created_at: "2026-10-01T10:00:00Z",
  updated_at: "2026-10-01T10:00:00Z",
};

describe("validateStudentForm", () => {
  it("accepts valid student details", () => {
    const errors = validateStudentForm({
      ...emptyStudentForm(),
      student_code: "STU2026500",
      name: "Priya Nair",
      department: "Mechanical",
      year: "3",
      email: "priya@example.edu",
      phone: "9123456789",
    });
    assert.deepEqual(errors, {});
  });

  it("rejects missing required fields, invalid year, and invalid email", () => {
    const errors = validateStudentForm({
      student_code: "A",
      name: "   ",
      department: "",
      year: "7",
      email: "not-an-email",
      phone: "1".repeat(25),
      is_active: true,
    });
    assert.ok(errors.student_code);
    assert.ok(errors.name);
    assert.ok(errors.department);
    assert.ok(errors.year);
    assert.ok(errors.email);
    assert.ok(errors.phone);
  });
});

describe("buildCreateStudentPayload", () => {
  it("trims required fields, lowercases email, and converts empty optional fields to null", () => {
    const payload = buildCreateStudentPayload({
      student_code: " STU2026888 ",
      name: " Rohan Verma ",
      department: " Civil ",
      year: "4",
      email: "  ROHAN@Example.EDU ",
      phone: "   ",
      is_active: false,
    });

    assert.deepEqual(payload, {
      student_code: "STU2026888",
      name: "Rohan Verma",
      department: "Civil",
      year: 4,
      email: "rohan@example.edu",
      phone: null,
      is_active: false,
    });
  });
});

describe("buildUpdateStudentPayload", () => {
  it("returns null when no fields are modified", () => {
    const form = studentToFormValues(SAMPLE_STUDENT);
    assert.equal(buildUpdateStudentPayload(SAMPLE_STUDENT, form), null);
  });

  it("includes only modified fields and preserves unmodified fields", () => {
    const form = {
      ...studentToFormValues(SAMPLE_STUDENT),
      department: "Data Science",
      year: "3",
    };

    const payload = buildUpdateStudentPayload(SAMPLE_STUDENT, form);
    assert.deepEqual(payload, {
      department: "Data Science",
      year: 3,
    });
  });
});
