"use client";

import { useCallback, useEffect, useState } from "react";
import { useMessAuth } from "@/components/mess/MessAuthContext";
import { MessShell } from "@/components/mess/MessShell";
import { ApiError } from "@/lib/api-client";
import { getAppTodayIsoDate } from "@/lib/dashboard";
import { messClient } from "@/lib/mess-client";
import {
  buildProcurementPayload,
  buildProcurementUpdatePayload,
  PROCUREMENT_UNITS,
  summarizeProcurementMetrics,
  validateProcurementForm,
} from "@/lib/mess-ops";
import type { ProcurementRecord, ProcurementSummary } from "@/lib/types";

const PAGE_SIZE = 15;

export default function MessProcurementPage() {
  const { user, loading: authLoading } = useMessAuth();

  const [items, setItems] = useState<ProcurementRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFromInput, setDateFromInput] = useState("");
  const [dateToInput, setDateToInput] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [summary, setSummary] = useState<ProcurementSummary | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingRecord, setEditingRecord] = useState<ProcurementRecord | null>(null);
  const [ingredientName, setIngredientName] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("kg");
  const [supplier, setSupplier] = useState("");
  const [purchaseDate, setPurchaseDate] = useState("");
  const [totalCost, setTotalCost] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, sumRes] = await Promise.all([
        messClient.listProcurement({
          search: searchQuery || undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          page,
          page_size: PAGE_SIZE,
        }),
        messClient.getProcurementSummary({
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
        }),
      ]);
      setItems(res.items);
      setTotal(res.total);
      setTotalPages(Math.max(1, res.total_pages));
      setSummary(sumRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load procurement records.");
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, page, searchQuery]);

  useEffect(() => {
    if (authLoading || !user) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadRecords();
    });
    return () => {
      active = false;
    };
  }, [authLoading, loadRecords, user]);

  const openCreate = () => {
    setModalMode("create");
    setEditingRecord(null);
    setIngredientName("");
    setQuantity("");
    setUnit("kg");
    setSupplier("");
    setPurchaseDate(getAppTodayIsoDate());
    setTotalCost("");
    setNotes("");
    setFormError(null);
  };

  const openEdit = (rec: ProcurementRecord) => {
    setModalMode("edit");
    setEditingRecord(rec);
    setIngredientName(rec.ingredient_name);
    setQuantity(rec.quantity);
    setUnit(rec.unit);
    setSupplier(rec.supplier);
    setPurchaseDate(rec.purchase_date);
    setTotalCost(rec.total_cost ?? "");
    setNotes(rec.notes ?? "");
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting || !modalMode) return;

    const validationErr = validateProcurementForm({
      ingredient_name: ingredientName,
      quantity,
      unit,
      purchase_date: purchaseDate,
      total_cost: totalCost,
      allowLegacyUnit: modalMode === "edit" ? editingRecord?.unit ?? null : null,
    });
    if (validationErr) {
      setFormError(validationErr);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      if (modalMode === "create") {
        const payload = buildProcurementPayload({
          ingredient_name: ingredientName,
          quantity,
          unit,
          supplier,
          purchase_date: purchaseDate,
          total_cost: totalCost,
          notes,
        });
        await messClient.createProcurement(payload);
        setBanner(`Added procurement record for ${payload.ingredient_name}.`);
      } else if (editingRecord) {
        const updatePayload = buildProcurementUpdatePayload(
          {
            ingredient_name: ingredientName,
            quantity,
            unit,
            supplier,
            purchase_date: purchaseDate,
            total_cost: totalCost,
            notes,
          },
          editingRecord.unit
        );
        await messClient.updateProcurement(editingRecord.id, updatePayload);
        setBanner(`Updated procurement record for ${updatePayload.ingredient_name}.`);
      }
      setModalMode(null);
      await loadRecords();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Failed to save procurement record."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <MessShell
      title="Procurement"
      subtitle="Ingredient purchase logs, quantities, suppliers, and purchase dates"
    >
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-[#735C4E]">
            Showing <span className="font-mono font-semibold text-[#2A0E00]">{total}</span>{" "}
            procurement records
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="rounded-xl bg-[#FF6A00] px-4 py-2 text-sm font-semibold text-[#2A0E00] shadow-xs hover:bg-[#E85E00] transition-colors"
          >
            + Add Procurement
          </button>
        </div>

        {banner && (
          <div className="flex items-center justify-between rounded-xl border border-[#FFB36B] bg-[#FFE2C2]/65 px-4 py-3 text-sm text-[#A63A00]">
            <span>{banner}</span>
            <button type="button" onClick={() => setBanner(null)} className="text-xs font-semibold underline">
              Dismiss
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearchQuery(searchInput.trim());
            setDateFrom(dateFromInput);
            setDateTo(dateToInput);
          }}
          className="grid grid-cols-1 gap-3 rounded-xl border border-[#F1D8C2] bg-white p-4 shadow-xs sm:grid-cols-12 sm:items-end"
        >
          <div className="sm:col-span-4">
            <label htmlFor="proc-search" className="block text-xs font-medium text-[#735C4E]">
              Search Ingredient or Supplier
            </label>
            <input
              id="proc-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="e.g. Rice, Milk, Local Dairy..."
              className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="proc-date-from" className="block text-xs font-medium text-[#735C4E]">
              Start Date
            </label>
            <input
              id="proc-date-from"
              type="date"
              value={dateFromInput}
              onChange={(e) => setDateFromInput(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 font-mono text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="proc-date-to" className="block text-xs font-medium text-[#735C4E]">
              End Date
            </label>
            <input
              id="proc-date-to"
              type="date"
              value={dateToInput}
              onChange={(e) => setDateToInput(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 font-mono text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
            />
          </div>
          <div className="flex gap-2 sm:col-span-4">
            <button
              type="submit"
              className="flex-1 rounded-lg bg-[#FF6A00] px-4 py-2 text-sm font-semibold text-[#2A0E00] shadow-xs hover:bg-[#E85E00] transition-colors"
            >
              Apply Filters
            </button>
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setSearchQuery("");
                setDateFromInput("");
                setDateToInput("");
                setDateFrom("");
                setDateTo("");
                setPage(1);
              }}
              className="rounded-lg border border-[#F1D8C2] bg-white px-4 py-2 text-sm font-medium text-[#2A0E00] hover:bg-[#FFF8F2]"
            >
              Clear Filters
            </button>
          </div>
        </form>

        {/* Procurement Summary Cards */}
        {summary && (() => {
          const metrics = summarizeProcurementMetrics(summary);
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-[#F1D8C2] bg-white p-4 shadow-xs">
                  <div className="text-xs font-medium text-[#735C4E]">Total Procurement Spend</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-[#A63A00]">
                    {summary.total_cost !== null ? `₹${Number(summary.total_cost).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—"}
                  </div>
                  <div className="mt-1 text-[11px] text-[#735C4E]">
                    {dateFrom || dateTo ? `${dateFrom || "Start"} → ${dateTo || "Today"}` : "All recorded dates"}
                  </div>
                </div>

                <div className="rounded-xl border border-[#F1D8C2] bg-white p-4 shadow-xs">
                  <div className="text-xs font-medium text-[#735C4E]">Total Purchase Records</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-[#2A0E00]">
                    {summary.total_records}
                  </div>
                  <div className="mt-1 text-[11px] text-[#735C4E]">
                    {(summary.by_ingredient ?? []).length} ingredient-unit groups
                  </div>
                </div>

                <div className="rounded-xl border border-[#F1D8C2] bg-white p-4 shadow-xs">
                  <div className="text-xs font-medium text-[#735C4E]">Total Quantity (By Unit)</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {metrics.quantitiesByUnit.length === 0 ? (
                      <span className="text-sm text-[#735C4E]">—</span>
                    ) : (
                      metrics.quantitiesByUnit.map((q) => (
                        <span
                          key={q.unit}
                          className="inline-flex items-center rounded-md border border-[#F1D8C2] bg-[#FFF8F2] px-2 py-0.5 font-mono text-xs font-semibold text-[#2A0E00]"
                        >
                          {q.totalQuantity} {q.unit}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-[#F1D8C2] bg-white p-4 shadow-xs">
                  <div className="text-xs font-medium text-[#735C4E]">Top Supplier</div>
                  <div className="mt-1 truncate text-base font-bold text-[#2A0E00]">
                    {metrics.topSupplier ? metrics.topSupplier.supplier : "—"}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[#735C4E]">
                    {metrics.topSupplier
                      ? `${metrics.topSupplier.recordCount} orders · ${metrics.topSupplier.totalCost !== null ? `₹${metrics.topSupplier.totalCost}` : "No cost"
                      }`
                      : "No supplier data"}
                  </div>
                </div>
              </div>

              {(summary.by_ingredient ?? []).length > 0 && (
                <div className="overflow-hidden rounded-xl border border-[#F1D8C2] bg-white shadow-xs">
                  <div className="border-b border-[#F1D8C2] bg-[#FFF8F2] px-4 py-2.5">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-[#735C4E]">
                      Ingredient-Wise Procurement Summary (Unit-Separated)
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 divide-y divide-[#F1D8C2] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
                    {(summary.by_ingredient ?? []).slice(0, 9).map((ing) => (
                      <div
                        key={`${ing.ingredient_name}-${ing.unit}`}
                        className="flex items-center justify-between border-b border-[#F1D8C2] px-4 py-2.5 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-[#2A0E00]">{ing.ingredient_name}</div>
                          <div className="font-mono text-[11px] text-[#735C4E]">
                            {ing.total_quantity} {ing.unit} · {ing.record_count} purchases
                          </div>
                        </div>
                        <div className="font-mono font-semibold text-[#A63A00]">
                          {ing.total_cost !== null ? `₹${ing.total_cost}` : "—"}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        <div className="overflow-hidden rounded-xl border border-[#F1D8C2] bg-white shadow-xs">
          {loading ? (
            <div className="p-6 text-sm text-[#735C4E]">Loading procurement records...</div>
          ) : error ? (
            <div className="p-6 text-sm text-amber-700">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => void loadRecords()}
                className="mt-3 rounded-lg bg-[#FF6A00] px-3 py-1.5 text-xs font-semibold text-[#2A0E00] hover:bg-[#E85E00]"
              >
                Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#735C4E]">
              No procurement records found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#F1D8C2] text-left text-sm">
                <thead className="bg-[#FFF8F2] text-xs font-semibold text-[#735C4E] uppercase">
                  <tr>
                    <th className="px-4 py-3">Ingredient</th>
                    <th className="px-4 py-3">Quantity</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Supplier</th>
                    <th className="px-4 py-3">Cost</th>
                    <th className="px-4 py-3">Notes</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1D8C2]">
                  {items.map((r) => (
                    <tr key={r.id} className="hover:bg-[#FFF8F2] transition-colors">
                      <td className="px-4 py-3 font-semibold text-[#2A0E00]">{r.ingredient_name}</td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {r.quantity} {r.unit}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#735C4E]">
                        {r.purchase_date}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#735C4E]">{r.supplier}</td>
                      <td className="px-4 py-3 font-mono text-xs font-medium text-[#2A0E00]">
                        {r.total_cost ? `₹${r.total_cost}` : "—"}
                      </td>
                      <td className="max-w-xs px-4 py-3 text-xs text-[#735C4E]">
                        {r.notes ? r.notes : <span className="italic text-[#848C94]">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          className="rounded-lg border border-[#F1D8C2] bg-white px-2.5 py-1 text-xs font-medium text-[#2A0E00] hover:bg-[#FFF8F2]"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-[#F1D8C2] bg-[#FFF8F2] px-4 py-3 text-xs text-[#735C4E]">
            <span>
              Showing {items.length} of {total} records
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-[#F1D8C2] bg-white px-3 py-1 font-medium disabled:opacity-50 hover:bg-[#FFF8F2]"
              >
                Previous
              </button>
              <span className="font-mono text-[#735C4E]">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-[#F1D8C2] bg-white px-3 py-1 font-medium disabled:opacity-50 hover:bg-[#FFF8F2]"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>

      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-[#F1D8C2] bg-white p-6 shadow-xl">
            <h2 className="font-bold text-lg text-[#2A0E00]">
              {modalMode === "create" ? "Add Procurement Record" : "Edit Procurement Record"}
            </h2>
            <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
              {formError && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-700">
                  {formError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-[#735C4E]">Ingredient *</label>
                <input
                  type="text"
                  required
                  value={ingredientName}
                  onChange={(e) => setIngredientName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#735C4E]">Quantity *</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 font-mono text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#735C4E]">Unit *</label>
                  <select
                    required
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
                  >
                    {PROCUREMENT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                    {modalMode === "edit" &&
                      editingRecord &&
                      !(PROCUREMENT_UNITS as readonly string[]).includes(
                        editingRecord.unit.toLowerCase()
                      ) && (
                        <option value={editingRecord.unit}>
                          {editingRecord.unit} (legacy)
                        </option>
                      )}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#735C4E]">Purchase Date *</label>
                  <input
                    type="date"
                    required
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 font-mono text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#735C4E]">Total Cost (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={totalCost}
                    onChange={(e) => setTotalCost(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 font-mono text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#735C4E]">Supplier</label>
                <input
                  type="text"
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  placeholder="Supplier name"
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="proc-notes" className="block text-xs font-medium text-[#735C4E]">
                  Notes (optional)
                </label>
                <textarea
                  id="proc-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional invoice, quality, or delivery notes"
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="rounded-lg border border-[#F1D8C2] px-4 py-2 text-xs font-medium text-[#2A0E00] hover:bg-[#FFF8F2]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#FF6A00] px-4 py-2 text-xs font-semibold text-[#2A0E00] shadow-xs hover:bg-[#E85E00] disabled:opacity-50 transition-colors"
                >
                  {submitting ? "Saving..." : "Save Record"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </MessShell>
  );
}
