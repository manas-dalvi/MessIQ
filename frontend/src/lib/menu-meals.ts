import type {
  MealSessionCreatePayload,
  MealSessionRecord,
  MealSessionUpdatePayload,
  MealType,
  MenuItemCreatePayload,
  MenuItemRecord,
  MenuItemUpdatePayload,
  SessionMenuAssignItem,
} from "./types.ts";

export interface MenuItemFormValues {
  name: string;
  category: string;
  description: string;
  is_active: boolean;
}

export type MenuItemFormErrors = Partial<
  Record<"name" | "category" | "description", string>
>;

export function emptyMenuItemForm(): MenuItemFormValues {
  return {
    name: "",
    category: "",
    description: "",
    is_active: true,
  };
}

export function menuItemToFormValues(item: MenuItemRecord): MenuItemFormValues {
  return {
    name: item.name,
    category: item.category,
    description: item.description ?? "",
    is_active: item.is_active,
  };
}

export function validateMenuItemForm(values: MenuItemFormValues): MenuItemFormErrors {
  const errors: MenuItemFormErrors = {};

  const name = values.name.trim();
  if (!name) {
    errors.name = "Dish name is required.";
  } else if (name.length > 150) {
    errors.name = "Dish name must be at most 150 characters.";
  }

  const category = values.category.trim();
  if (!category) {
    errors.category = "Category is required.";
  } else if (category.length > 60) {
    errors.category = "Category must be at most 60 characters.";
  }

  return errors;
}

export function buildCreateMenuItemPayload(
  values: MenuItemFormValues
): MenuItemCreatePayload {
  const description = values.description.trim();
  return {
    name: values.name.trim(),
    category: values.category.trim(),
    description: description || null,
    is_active: values.is_active,
  };
}

export function buildUpdateMenuItemPayload(
  original: MenuItemRecord,
  values: MenuItemFormValues
): MenuItemUpdatePayload | null {
  const updates: MenuItemUpdatePayload = {};

  const nextName = values.name.trim();
  if (nextName !== original.name) {
    updates.name = nextName;
  }

  const nextCategory = values.category.trim();
  if (nextCategory !== original.category) {
    updates.category = nextCategory;
  }

  const nextDescription = values.description.trim() || null;
  const origDescription = original.description || null;
  if (nextDescription !== origDescription) {
    updates.description = nextDescription;
  }

  return Object.keys(updates).length > 0 ? updates : null;
}

export interface MealSessionFormValues {
  session_date: string;
  meal_type: MealType;
  start_time: string;
  end_time: string;
  notes: string;
}

export type MealSessionFormErrors = Partial<
  Record<"session_date" | "meal_type" | "start_time" | "end_time", string>
>;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_MEAL_TYPES = new Set<MealType>(["breakfast", "lunch", "dinner"]);

export function emptyMealSessionForm(defaultDate = ""): MealSessionFormValues {
  return {
    session_date: defaultDate,
    meal_type: "lunch",
    start_time: "",
    end_time: "",
    notes: "",
  };
}

export function mealSessionToFormValues(
  session: MealSessionRecord
): MealSessionFormValues {
  return {
    session_date: session.session_date,
    meal_type: session.meal_type,
    start_time: session.start_time ? session.start_time.slice(0, 5) : "",
    end_time: session.end_time ? session.end_time.slice(0, 5) : "",
    notes: session.notes ?? "",
  };
}

export function validateMealSessionForm(
  values: MealSessionFormValues
): MealSessionFormErrors {
  const errors: MealSessionFormErrors = {};

  const dateStr = values.session_date.trim();
  if (!ISO_DATE_RE.test(dateStr)) {
    errors.session_date = "Enter a valid date (YYYY-MM-DD).";
  } else {
    const parsed = new Date(`${dateStr}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateStr) {
      errors.session_date = "Enter a valid calendar date.";
    }
  }

  if (!VALID_MEAL_TYPES.has(values.meal_type)) {
    errors.meal_type = "Meal type must be breakfast, lunch, or dinner.";
  }

  const start = values.start_time.trim();
  const end = values.end_time.trim();
  if (start && end && end <= start) {
    errors.end_time = "End time must be after start time.";
  }

  return errors;
}

export function buildCreateMealSessionPayload(
  values: MealSessionFormValues
): MealSessionCreatePayload {
  return {
    session_date: values.session_date.trim(),
    meal_type: values.meal_type,
    start_time: values.start_time.trim() || null,
    end_time: values.end_time.trim() || null,
    notes: values.notes.trim() || null,
  };
}

export function buildUpdateMealSessionPayload(
  original: MealSessionRecord,
  values: MealSessionFormValues
): MealSessionUpdatePayload | null {
  const updates: MealSessionUpdatePayload = {};

  const nextDate = values.session_date.trim();
  if (nextDate !== original.session_date) {
    updates.session_date = nextDate;
  }

  if (values.meal_type !== original.meal_type) {
    updates.meal_type = values.meal_type;
  }

  const nextStart = values.start_time.trim() || null;
  const origStart = original.start_time ? original.start_time.slice(0, 5) : null;
  if (nextStart !== origStart) {
    updates.start_time = nextStart;
  }

  const nextEnd = values.end_time.trim() || null;
  const origEnd = original.end_time ? original.end_time.slice(0, 5) : null;
  if (nextEnd !== origEnd) {
    updates.end_time = nextEnd;
  }

  const nextNotes = values.notes.trim() || null;
  const origNotes = original.notes || null;
  if (nextNotes !== origNotes) {
    updates.notes = nextNotes;
  }

  return Object.keys(updates).length > 0 ? updates : null;
}

/**
 * Deduplicate selected menu item IDs and exclude IDs already scheduled in the session.
 */
export function buildSessionMenuAssignItems(
  selectedIds: number[],
  alreadyAssignedIds: number[],
  startingOrder = 0
): SessionMenuAssignItem[] {
  const assignedSet = new Set(alreadyAssignedIds);
  const seen = new Set<number>();
  const items: SessionMenuAssignItem[] = [];

  for (const id of selectedIds) {
    if (!Number.isInteger(id) || id < 1 || assignedSet.has(id) || seen.has(id)) {
      continue;
    }
    seen.add(id);
    items.push({
      menu_item_id: id,
      display_order: startingOrder + items.length,
    });
  }

  return items;
}
