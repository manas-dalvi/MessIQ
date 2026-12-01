import type {
  AdminRole,
  StaffCreatePayload,
  StaffRecord,
  StaffUpdatePayload,
} from "./types.ts";

export interface StaffFormValues {
  name: string;
  email: string;
  password: string;
  is_active: boolean;
}

export type StaffFormErrors = Partial<
  Record<"name" | "email" | "password", string>
>;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emptyStaffForm(): StaffFormValues {
  return {
    name: "",
    email: "",
    password: "",
    is_active: true,
  };
}

export function staffToFormValues(staff: StaffRecord): StaffFormValues {
  return {
    name: staff.name,
    email: staff.email,
    password: "",
    is_active: staff.is_active,
  };
}

export function validateStaffForm(
  values: StaffFormValues,
  mode: "create" | "edit"
): StaffFormErrors {
  const errors: StaffFormErrors = {};

  const name = values.name.trim();
  if (!name) {
    errors.name = "Staff name is required.";
  } else if (name.length > 120) {
    errors.name = "Staff name must be at most 120 characters.";
  }

  const email = values.email.trim();
  if (!email) {
    errors.email = "Email address is required.";
  } else if (email.length > 255) {
    errors.email = "Email must be at most 255 characters.";
  } else if (!EMAIL_REGEX.test(email)) {
    errors.email = "Enter a valid email address.";
  }

  if (mode === "create") {
    if (values.password.length < 8) {
      errors.password = "Password must be at least 8 characters.";
    } else if (values.password.length > 256) {
      errors.password = "Password must be at most 256 characters.";
    }
  }

  return errors;
}

export function buildCreateStaffPayload(
  values: StaffFormValues
): StaffCreatePayload {
  return {
    name: values.name.trim(),
    email: values.email.trim().toLowerCase(),
    password: values.password,
    role: "mess_staff",
    is_active: values.is_active,
  };
}

/**
 * Build a minimal PUT /staff/{id} payload containing only modified profile fields.
 * Excludes password and role per backend StaffUpdate schema.
 */
export function buildUpdateStaffPayload(
  original: StaffRecord,
  values: StaffFormValues
): StaffUpdatePayload | null {
  const updates: StaffUpdatePayload = {};

  const nextName = values.name.trim();
  if (nextName !== original.name) {
    updates.name = nextName;
  }

  const nextEmail = values.email.trim().toLowerCase();
  if (nextEmail !== original.email.toLowerCase()) {
    updates.email = nextEmail;
  }

  return Object.keys(updates).length > 0 ? updates : null;
}

export function canToggleStaffStatus(
  target: StaffRecord,
  currentAdminId: number | undefined
): { allowed: boolean; reason?: string } {
  if (currentAdminId !== undefined && target.id === currentAdminId && target.is_active) {
    return {
      allowed: false,
      reason: "You cannot deactivate your own administrator account.",
    };
  }
  return { allowed: true };
}

export function canChangeStaffRole(
  target: StaffRecord,
  nextRole: AdminRole,
  currentAdminId: number | undefined
): { allowed: boolean; reason?: string } {
  if (
    currentAdminId !== undefined &&
    target.id === currentAdminId &&
    target.role === "admin" &&
    nextRole !== "admin"
  ) {
    return {
      allowed: false,
      reason: "You cannot demote your own administrator account.",
    };
  }
  return { allowed: true };
}
