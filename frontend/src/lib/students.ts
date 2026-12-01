import type {
  StudentCreatePayload,
  StudentRecord,
  StudentUpdatePayload,
} from "./types.ts";

export interface StudentFormValues {
  student_code: string;
  name: string;
  department: string;
  year: string;
  email: string;
  phone: string;
  is_active: boolean;
}

export type StudentFormErrors = Partial<
  Record<"student_code" | "name" | "department" | "year" | "email" | "phone", string>
>;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emptyStudentForm(): StudentFormValues {
  return {
    student_code: "",
    name: "",
    department: "",
    year: "1",
    email: "",
    phone: "",
    is_active: true,
  };
}

export function studentToFormValues(student: StudentRecord): StudentFormValues {
  return {
    student_code: student.student_code,
    name: student.name,
    department: student.department,
    year: String(student.year),
    email: student.email ?? "",
    phone: student.phone ?? "",
    is_active: student.is_active,
  };
}

export function validateStudentForm(values: StudentFormValues): StudentFormErrors {
  const errors: StudentFormErrors = {};

  const code = values.student_code.trim();
  if (code.length < 2) {
    errors.student_code = "Student code must be at least 2 characters.";
  } else if (code.length > 50) {
    errors.student_code = "Student code must be at most 50 characters.";
  }

  const name = values.name.trim();
  if (!name) {
    errors.name = "Student name is required.";
  } else if (name.length > 120) {
    errors.name = "Student name must be at most 120 characters.";
  }

  const department = values.department.trim();
  if (!department) {
    errors.department = "Department is required.";
  } else if (department.length > 100) {
    errors.department = "Department must be at most 100 characters.";
  }

  const parsedYear = Number(values.year);
  if (!Number.isInteger(parsedYear) || parsedYear < 1 || parsedYear > 6) {
    errors.year = "Academic year must be between 1 and 6.";
  }

  const email = values.email.trim();
  if (email) {
    if (email.length > 255) {
      errors.email = "Email must be at most 255 characters.";
    } else if (!EMAIL_REGEX.test(email)) {
      errors.email = "Enter a valid email address.";
    }
  }

  const phone = values.phone.trim();
  if (phone && phone.length > 20) {
    errors.phone = "Phone number must be at most 20 characters.";
  }

  return errors;
}

export function buildCreateStudentPayload(
  values: StudentFormValues
): StudentCreatePayload {
  const email = values.email.trim();
  const phone = values.phone.trim();
  return {
    student_code: values.student_code.trim(),
    name: values.name.trim(),
    department: values.department.trim(),
    year: Number(values.year),
    email: email ? email.toLowerCase() : null,
    phone: phone || null,
    is_active: values.is_active,
  };
}

/**
 * Build a minimal PUT /students/{id} payload containing only modified fields.
 * Returns null when no supported fields were changed.
 */
export function buildUpdateStudentPayload(
  original: StudentRecord,
  values: StudentFormValues
): StudentUpdatePayload | null {
  const updates: StudentUpdatePayload = {};

  const nextCode = values.student_code.trim();
  if (nextCode !== original.student_code) {
    updates.student_code = nextCode;
  }

  const nextName = values.name.trim();
  if (nextName !== original.name) {
    updates.name = nextName;
  }

  const nextDepartment = values.department.trim();
  if (nextDepartment !== original.department) {
    updates.department = nextDepartment;
  }

  const nextYear = Number(values.year);
  if (nextYear !== original.year) {
    updates.year = nextYear;
  }

  const rawEmail = values.email.trim();
  const nextEmail = rawEmail ? rawEmail.toLowerCase() : null;
  const origEmail = original.email ? original.email.toLowerCase() : null;
  if (nextEmail !== origEmail) {
    updates.email = nextEmail;
  }

  const rawPhone = values.phone.trim();
  const nextPhone = rawPhone || null;
  const origPhone = original.phone || null;
  if (nextPhone !== origPhone) {
    updates.phone = nextPhone;
  }

  return Object.keys(updates).length > 0 ? updates : null;
}
