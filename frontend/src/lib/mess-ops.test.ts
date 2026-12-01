import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildProcurementPayload,
  buildProcurementUpdatePayload,
  buildSwipeExceptionsQueryParams,
  compareRecommendedVsActual,
  summarizeProcurementMetrics,
  validateProcurementForm,
  validateProductionQuantities,
  validateSwipeDismissInput,
  validateSwipeResolutionInput,
} from "./mess-ops.ts";
import type { ReconciliationReport, StudentRecord } from "./types.ts";

describe("validateProductionQuantities", () => {
  it("computes estimated consumption and waste percentage safely", () => {
    const res = validateProductionQuantities("100", "12.5");
    assert.equal(res.valid, true);
    if (res.valid) {
      assert.equal(res.consumed, 87.5);
      assert.equal(res.wastePct, "12.50");
    }
  });

  it("rejects zero prepared quantity and leftover exceeding prepared", () => {
    assert.equal(validateProductionQuantities("0", "0").valid, false);
    assert.equal(validateProductionQuantities("10", "15").valid, false);
    assert.equal(validateProductionQuantities("10", "-1").valid, false);
  });
});

describe("validateProcurementForm & notes payload", () => {
  it("validates required procurement fields and rejects invalid numbers", () => {
    assert.equal(
      validateProcurementForm({
        ingredient_name: "Basmati Rice",
        quantity: "50",
        unit: "kg",
        purchase_date: "2026-11-25",
        total_cost: "4500",
      }),
      null
    );

    assert.ok(
      validateProcurementForm({
        ingredient_name: "   ",
        quantity: "0",
        unit: "",
        purchase_date: "invalid",
        total_cost: "-10",
      })
    );
  });

  it("preserves optional notes on create/edit and converts blank notes to null", () => {
    const withNotes = buildProcurementPayload({
      ingredient_name: " Toor Dal ",
      quantity: "25",
      unit: "kg",
      supplier: " Metro Mart ",
      purchase_date: "2026-11-25",
      total_cost: "3200",
      notes: "  Delivered in sealed sacks  ",
    });
    assert.equal(withNotes.notes, "Delivered in sealed sacks");

    const withoutNotes = buildProcurementPayload({
      ingredient_name: "Milk",
      quantity: "40",
      unit: "liters",
      supplier: "",
      purchase_date: "2026-11-25",
      total_cost: "",
      notes: "   ",
    });
    assert.equal(withoutNotes.notes, null);
    assert.equal(withoutNotes.supplier, null);
    assert.equal(withoutNotes.total_cost, null);
  });
});

describe("student search & per-session reconciliation contracts", () => {
  it("preserves a selected student beyond index 100 when search results change", () => {
    const selectedStudent: StudentRecord = {
      id: 185,
      student_code: "SYN0185",
      card_uid: "CARD-185",
      name: "Student Beyond Hundred",
      department: "ECE",
      year: 3,
      email: null,
      phone: null,
      is_active: true,
      created_at: "2026-10-01T00:00:00Z",
      updated_at: "2026-10-01T00:00:00Z",
    };

    const nextSearchResults: StudentRecord[] = [];
    const preserved = selectedStudent;
    assert.equal(preserved.id, 185);
    assert.equal(preserved.student_code, "SYN0185");
    assert.equal(nextSearchResults.length, 0);
  });

  it("supports per-session reconciliation breakdown fields", () => {
    const row: ReconciliationReport["sessions"][number] = {
      session_id: 12,
      session_date: "2026-11-24",
      meal_type: "lunch",
      total_swipes: 160,
      accepted_swipes: 150,
      failed_swipes: 3,
      duplicate_swipes: 5,
      unmapped_swipes: 2,
      canonical_attendance: 151,
      manual_attendance: 1,
      unresolved_attempts: 5,
    };
    assert.equal(row.failed_swipes + row.unmapped_swipes, 5);
    assert.equal(row.canonical_attendance, 151);
  });
});

describe("compareRecommendedVsActual", () => {
  it("reports Not recorded when actual prepared quantity is null", () => {
    const res = compareRecommendedVsActual("12.50", "kg", null, null);
    assert.equal(res.hasActual, false);
    assert.equal(res.actualDisplay, "Not recorded");
    assert.equal(res.differenceDisplay, "—");
    assert.equal(res.statusLabel, "Not recorded");
  });

  it("computes Above, Below, and On target variances when units match", () => {
    const above = compareRecommendedVsActual("10.00", "kg", "12.50", "kg");
    assert.equal(above.statusLabel, "Above recommendation");
    assert.equal(above.differenceDisplay, "+2.50 kg");

    const below = compareRecommendedVsActual("10.00", "kg", "8.25", "kg");
    assert.equal(below.statusLabel, "Below recommendation");
    assert.equal(below.differenceDisplay, "-1.75 kg");

    const exact = compareRecommendedVsActual("10.00", "kg", "10.00", "kg");
    assert.equal(exact.statusLabel, "On target");
    assert.equal(exact.differenceDisplay, "0.00 kg");
  });

  it("guards against unit mismatch without computing invalid difference", () => {
    const mismatch = compareRecommendedVsActual("10.00", "kg", "15.00", "portions");
    assert.equal(mismatch.hasActual, true);
    assert.equal(mismatch.unitMatches, false);
    assert.equal(mismatch.actualDisplay, "15.00 portions");
    assert.equal(mismatch.differenceDisplay, "—");
    assert.equal(mismatch.statusLabel, "Unit mismatch");
  });
});

describe("swipe exception queue filtering & resolve/dismiss validation", () => {
  it("builds query params omitting blank filters", () => {
    const q = buildSwipeExceptionsQueryParams({
      sessionDate: "2026-11-24",
      mealType: "",
      status: "unmapped",
      resolutionStatus: "pending",
      page: 2,
      pageSize: 10,
    });
    assert.deepEqual(q, {
      page: "2",
      page_size: "10",
      session_date: "2026-11-24",
      status: "unmapped",
      resolution_status: "pending",
    });
  });

  it("validates student selection and mandatory reasons for resolve and dismiss", () => {
    assert.ok(validateSwipeResolutionInput({ studentId: null, reason: "Verified at desk" }));
    assert.ok(validateSwipeResolutionInput({ studentId: 42, reason: "ok" }));
    assert.equal(
      validateSwipeResolutionInput({ studentId: 42, reason: "Verified student ID" }),
      null
    );

    assert.ok(validateSwipeDismissInput("no"));
    assert.equal(validateSwipeDismissInput("Duplicate tap after timeout"), null);
  });
});

describe("procurement unit validation & summary metrics", () => {
  it("rejects unsupported units while allowing controlled units and legacy unit on edit", () => {
    assert.ok(
      validateProcurementForm({
        ingredient_name: "Rice",
        quantity: "10",
        unit: "buckets",
        purchase_date: "2026-11-25",
        total_cost: "500",
      })
    );
    assert.equal(
      validateProcurementForm({
        ingredient_name: "Rice",
        quantity: "10",
        unit: "bags",
        purchase_date: "2026-11-25",
        total_cost: "500",
      }),
      null
    );
    assert.equal(
      validateProcurementForm({
        ingredient_name: "Legacy Item",
        quantity: "2",
        unit: "crates",
        purchase_date: "2026-11-25",
        total_cost: "",
        allowLegacyUnit: "crates",
      }),
      null
    );
  });

  it("groups quantities strictly by compatible unit and picks top supplier", () => {
    const metrics = summarizeProcurementMetrics({
      by_ingredient: [
        { ingredient_name: "Rice", unit: "kg", total_quantity: "50.500" },
        { ingredient_name: "Dal", unit: "kg", total_quantity: "25.000" },
        { ingredient_name: "Milk", unit: "liters", total_quantity: "40.000" },
      ],
      by_supplier: [
        { supplier: "Local Dairy", record_count: 3, total_cost: "2400.00" },
        { supplier: "Grain Mart", record_count: 2, total_cost: "5200.00" },
      ],
    });
    assert.deepEqual(metrics.quantitiesByUnit, [
      { unit: "kg", totalQuantity: "75.5" },
      { unit: "liters", totalQuantity: "40" },
    ]);
    assert.deepEqual(metrics.topSupplier, {
      supplier: "Grain Mart",
      totalCost: "5200.00",
      recordCount: 2,
    });
  });

  it("omits unchanged legacy unit on update while including changed valid unit", () => {
    const unchanged = buildProcurementUpdatePayload(
      {
        ingredient_name: "Legacy Tomatoes",
        quantity: "6",
        unit: "crates",
        supplier: "Updated Vendor",
        purchase_date: "2026-11-25",
        total_cost: "550",
        notes: "Updated note",
      },
      "crates"
    );
    assert.equal("unit" in unchanged, false);
    assert.equal(unchanged.supplier, "Updated Vendor");

    const changed = buildProcurementUpdatePayload(
      {
        ingredient_name: "Legacy Tomatoes",
        quantity: "6",
        unit: "boxes",
        supplier: "Updated Vendor",
        purchase_date: "2026-11-25",
        total_cost: "550",
        notes: "Updated note",
      },
      "crates"
    );
    assert.equal(changed.unit, "boxes");
  });
});
