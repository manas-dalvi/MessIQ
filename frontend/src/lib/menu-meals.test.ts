import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildCreateMealSessionPayload,
  buildCreateMenuItemPayload,
  buildSessionMenuAssignItems,
  buildUpdateMealSessionPayload,
  buildUpdateMenuItemPayload,
  emptyMealSessionForm,
  emptyMenuItemForm,
  mealSessionToFormValues,
  menuItemToFormValues,
  validateMealSessionForm,
  validateMenuItemForm,
} from "./menu-meals.ts";
import type { MealSessionRecord, MenuItemRecord } from "./types.ts";

const SAMPLE_DISH: MenuItemRecord = {
  id: 10,
  name: "Masala Dosa",
  category: "breakfast",
  description: "Crispy rice crepe with potato filling",
  is_active: true,
  created_at: "2026-10-01T08:00:00Z",
  updated_at: "2026-10-01T08:00:00Z",
};

const SAMPLE_SESSION: MealSessionRecord = {
  id: 55,
  session_date: "2026-11-26",
  meal_type: "lunch",
  start_time: "12:30:00",
  end_time: "14:30:00",
  notes: "Regular weekday lunch",
};

describe("menu item helpers", () => {
  it("validates required dish name and category", () => {
    assert.deepEqual(
      validateMenuItemForm({
        ...emptyMenuItemForm(),
        name: "Idli Sambar",
        category: "breakfast",
      }),
      {}
    );

    const errs = validateMenuItemForm({
      ...emptyMenuItemForm(),
      name: "  ",
      category: "",
    });
    assert.ok(errs.name);
    assert.ok(errs.category);
  });

  it("builds trimmed create and diff-only update payloads", () => {
    assert.deepEqual(
      buildCreateMenuItemPayload({
        name: "  Poha ",
        category: " breakfast ",
        description: "   ",
        is_active: false,
      }),
      {
        name: "Poha",
        category: "breakfast",
        description: null,
        is_active: false,
      }
    );

    const unchanged = menuItemToFormValues(SAMPLE_DISH);
    assert.equal(buildUpdateMenuItemPayload(SAMPLE_DISH, unchanged), null);

    const modified = {
      ...unchanged,
      description: "   ",
    };
    assert.deepEqual(buildUpdateMenuItemPayload(SAMPLE_DISH, modified), {
      description: null,
    });
  });
});

describe("meal session helpers", () => {
  it("validates date, meal type, and time window", () => {
    assert.deepEqual(
      validateMealSessionForm({
        session_date: "2026-11-26",
        meal_type: "dinner",
        start_time: "19:30",
        end_time: "21:30",
        notes: "",
      }),
      {}
    );

    const errs = validateMealSessionForm({
      ...emptyMealSessionForm("2026-02-30"),
      start_time: "14:00",
      end_time: "13:00",
    });
    assert.ok(errs.session_date);
    assert.ok(errs.end_time);
  });

  it("builds create and diff-only update payloads for meal sessions", () => {
    assert.deepEqual(
      buildCreateMealSessionPayload({
        session_date: "2026-11-27",
        meal_type: "breakfast",
        start_time: "07:30",
        end_time: "09:30",
        notes: "  ",
      }),
      {
        session_date: "2026-11-27",
        meal_type: "breakfast",
        start_time: "07:30",
        end_time: "09:30",
        notes: null,
      }
    );

    const unchanged = mealSessionToFormValues(SAMPLE_SESSION);
    assert.equal(buildUpdateMealSessionPayload(SAMPLE_SESSION, unchanged), null);

    const updated = { ...unchanged, notes: "Special menu" };
    assert.deepEqual(buildUpdateMealSessionPayload(SAMPLE_SESSION, updated), {
      notes: "Special menu",
    });
  });

  it("deduplicates selected dishes and excludes already assigned dishes", () => {
    const items = buildSessionMenuAssignItems([10, 12, 10, 15], [10], 2);
    assert.deepEqual(items, [
      { menu_item_id: 12, display_order: 2 },
      { menu_item_id: 15, display_order: 3 },
    ]);
  });
});
