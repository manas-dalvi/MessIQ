export function validateProductionQuantities(
  preparedRaw: string,
  leftoverRaw: string
): { valid: true; prepared: number; leftover: number; consumed: number; wastePct: string } | { valid: false; error: string } {
  const prepared = Number(preparedRaw);
  const leftover = Number(leftoverRaw);

  if (!Number.isFinite(prepared) || prepared <= 0) {
    return { valid: false, error: "Prepared quantity must be greater than 0." };
  }
  if (!Number.isFinite(leftover) || leftover < 0) {
    return { valid: false, error: "Leftover quantity cannot be negative." };
  }
  if (leftover > prepared) {
    return { valid: false, error: "Leftover quantity cannot exceed prepared quantity." };
  }

  const consumed = Number((prepared - leftover).toFixed(2));
  const wastePct = ((leftover / prepared) * 100).toFixed(2);
  return { valid: true, prepared, leftover, consumed, wastePct };
}

export const PROCUREMENT_UNITS = [
  "kg",
  "g",
  "liters",
  "ml",
  "pieces",
  "units",
  "bags",
  "packets",
  "boxes",
] as const;

export function validateProcurementForm(values: {
  ingredient_name: string;
  quantity: string;
  unit: string;
  purchase_date: string;
  total_cost: string;
  allowLegacyUnit?: string | null;
}): string | null {
  if (!values.ingredient_name.trim()) return "Ingredient name is required.";
  const qty = Number(values.quantity);
  if (!Number.isFinite(qty) || qty <= 0) return "Quantity must be greater than 0.";
  const normalizedUnit = values.unit.trim().toLowerCase();
  if (!normalizedUnit) return "Unit is required.";
  const legacyMatch =
    values.allowLegacyUnit &&
    normalizedUnit === values.allowLegacyUnit.trim().toLowerCase();
  if (
    !legacyMatch &&
    !(PROCUREMENT_UNITS as readonly string[]).includes(normalizedUnit)
  ) {
    return `Unit must be one of: ${PROCUREMENT_UNITS.join(", ")}.`;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.purchase_date.trim())) {
    return "Purchase date must be YYYY-MM-DD.";
  }
  if (values.total_cost.trim()) {
    const cost = Number(values.total_cost);
    if (!Number.isFinite(cost) || cost < 0) {
      return "Total cost cannot be negative.";
    }
  }
  return null;
}

export function buildProcurementPayload(values: {
  ingredient_name: string;
  quantity: string;
  unit: string;
  supplier: string;
  purchase_date: string;
  total_cost: string;
  notes: string;
}) {
  return {
    ingredient_name: values.ingredient_name.trim(),
    quantity: Number(values.quantity),
    unit: values.unit.trim(),
    supplier: values.supplier.trim() || null,
    purchase_date: values.purchase_date.trim(),
    total_cost: values.total_cost.trim() ? Number(values.total_cost) : null,
    notes: values.notes.trim() || null,
  };
}

export function buildProcurementUpdatePayload(
  values: {
    ingredient_name: string;
    quantity: string;
    unit: string;
    supplier: string;
    purchase_date: string;
    total_cost: string;
    notes: string;
  },
  existingUnit: string
) {
  const base = buildProcurementPayload(values);
  const unitUnchanged =
    base.unit.toLowerCase() === existingUnit.trim().toLowerCase();
  return {
    ingredient_name: base.ingredient_name,
    quantity: base.quantity,
    ...(unitUnchanged ? {} : { unit: base.unit }),
    supplier: base.supplier || "Unspecified Supplier",
    purchase_date: base.purchase_date,
    total_cost: base.total_cost,
    notes: base.notes,
  };
}

export interface RecommendationComparison {
  hasActual: boolean;
  unitMatches: boolean;
  actualDisplay: string;
  difference: number | null;
  differenceDisplay: string;
  statusLabel:
    | "Above recommendation"
    | "Below recommendation"
    | "On target"
    | "Unit mismatch"
    | "Not recorded";
}

export function compareRecommendedVsActual(
  recommendedQty: string | number | null | undefined,
  recommendedUnit: string,
  actualQty: string | number | null | undefined,
  actualUnit: string | null | undefined
): RecommendationComparison {
  if (actualQty === null || actualQty === undefined || actualQty === "") {
    return {
      hasActual: false,
      unitMatches: false,
      actualDisplay: "Not recorded",
      difference: null,
      differenceDisplay: "—",
      statusLabel: "Not recorded",
    };
  }
  const actualNum = Number(actualQty);
  const recNum = Number(recommendedQty);
  const resolvedActualUnit = actualUnit || recommendedUnit;
  const actualDisplay = `${Number.isFinite(actualNum) ? actualNum.toFixed(2) : actualQty} ${resolvedActualUnit}`;
  if (!Number.isFinite(actualNum) || !Number.isFinite(recNum)) {
    return {
      hasActual: true,
      unitMatches: false,
      actualDisplay,
      difference: null,
      differenceDisplay: "—",
      statusLabel: "Not recorded",
    };
  }
  if (actualUnit && actualUnit !== recommendedUnit) {
    return {
      hasActual: true,
      unitMatches: false,
      actualDisplay,
      difference: null,
      differenceDisplay: "—",
      statusLabel: "Unit mismatch",
    };
  }
  const diff = Number((actualNum - recNum).toFixed(2));
  const absDiff = Math.abs(diff);
  if (absDiff < 0.005) {
    return {
      hasActual: true,
      unitMatches: true,
      actualDisplay,
      difference: 0,
      differenceDisplay: `0.00 ${recommendedUnit}`,
      statusLabel: "On target",
    };
  }
  const sign = diff > 0 ? "+" : "-";
  return {
    hasActual: true,
    unitMatches: true,
    actualDisplay,
    difference: diff,
    differenceDisplay: `${sign}${absDiff.toFixed(2)} ${recommendedUnit}`,
    statusLabel: diff > 0 ? "Above recommendation" : "Below recommendation",
  };
}

export function buildSwipeExceptionsQueryParams(filters: {
  sessionDate?: string;
  mealType?: string;
  status?: "" | "failed" | "unmapped";
  resolutionStatus?: "" | "pending" | "reconciled" | "dismissed";
  page?: number;
  pageSize?: number;
}): Record<string, string> {
  const params: Record<string, string> = {
    page: String(filters.page ?? 1),
    page_size: String(filters.pageSize ?? 10),
  };
  if (filters.sessionDate?.trim()) params.session_date = filters.sessionDate.trim();
  if (filters.mealType?.trim()) params.meal_type = filters.mealType.trim();
  if (filters.status) params.status = filters.status;
  if (filters.resolutionStatus) params.resolution_status = filters.resolutionStatus;
  return params;
}

export function validateSwipeResolutionInput(input: {
  studentId: number | null | undefined;
  reason: string;
}): string | null {
  if (!input.studentId || input.studentId <= 0) {
    return "Please select an active student to map this swipe.";
  }
  if (input.reason.trim().length < 3) {
    return "Resolution reason must be at least 3 characters.";
  }
  return null;
}

export function validateSwipeDismissInput(reason: string): string | null {
  if (reason.trim().length < 3) {
    return "Dismissal reason must be at least 3 characters.";
  }
  return null;
}

export interface ProcurementMetricsView {
  quantitiesByUnit: Array<{ unit: string; totalQuantity: string }>;
  topSupplier: { supplier: string; totalCost: string | null; recordCount: number } | null;
}

export function summarizeProcurementMetrics(summary: {
  by_ingredient?: Array<{
    ingredient_name: string;
    unit: string;
    total_quantity: string;
  }>;
  by_supplier?: Array<{
    supplier: string;
    record_count: number;
    total_cost: string | null;
  }>;
}): ProcurementMetricsView {
  const unitMap = new Map<string, number>();
  for (const row of summary.by_ingredient ?? []) {
    const qty = Number(row.total_quantity);
    if (Number.isFinite(qty)) {
      unitMap.set(row.unit, (unitMap.get(row.unit) ?? 0) + qty);
    }
  }
  const quantitiesByUnit = Array.from(unitMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([unit, total]) => ({
      unit,
      totalQuantity: total.toFixed(3).replace(/\.?0+$/, ""),
    }));

  const suppliers = summary.by_supplier ?? [];
  let topSupplier: ProcurementMetricsView["topSupplier"] = null;
  for (const s of suppliers) {
    if (!topSupplier) {
      topSupplier = {
        supplier: s.supplier,
        totalCost: s.total_cost,
        recordCount: s.record_count,
      };
      continue;
    }
    const curCost = s.total_cost !== null ? Number(s.total_cost) : -1;
    const bestCost = topSupplier.totalCost !== null ? Number(topSupplier.totalCost) : -1;
    if (curCost > bestCost || (curCost === bestCost && s.record_count > topSupplier.recordCount)) {
      topSupplier = {
        supplier: s.supplier,
        totalCost: s.total_cost,
        recordCount: s.record_count,
      };
    }
  }

  return { quantitiesByUnit, topSupplier };
}
