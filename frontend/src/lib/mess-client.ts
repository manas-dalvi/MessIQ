import { ApiError } from "@/lib/api-client";
import type {
  AttendanceActivityRecord,
  AttendanceSummary,
  AuthenticatedUser,
  FeedbackDetailRecord,
  FeedbackSummary,
  FoodProductionRecord,
  MealSessionRecord,
  MealType,
  MenuAttendanceFeedbackSummary,
  MenuItemRecord,
  PaginatedResponse,
  ProcurementRecord,
  ProcurementSummary,
  RecommendationDetailRecord,
  RecommendationGenerateResult,
  ReconciliationReport,
  SessionMenuItemRecord,
  StudentRecord,
  SwipeExceptionRecord,
  SwipeExceptionStatus,
  SwipeResolutionStatus,
  WasteReportSummary,
} from "@/lib/types";

async function messRequestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail =
      typeof data?.detail === "string"
        ? data.detail
        : Array.isArray(data?.detail)
          ? data.detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join(", ")
          : "Request failed";
    throw new ApiError(detail || "Request failed", res.status);
  }
  return data as T;
}

export const messClient = {
  login(email: string, password: string): Promise<{ user: AuthenticatedUser }> {
    return messRequestJson<{ user: AuthenticatedUser }>("/api/mess-auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },

  me(): Promise<{ user: AuthenticatedUser }> {
    return messRequestJson<{ user: AuthenticatedUser }>("/api/mess-auth/me");
  },

  logout(): Promise<{ message: string }> {
    return messRequestJson<{ message: string }>("/api/mess-auth/logout", {
      method: "POST",
    });
  },

  listMeals(params: {
    session_date?: string;
    date_from?: string;
    date_to?: string;
    meal_type?: MealType | "";
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<MealSessionRecord>> {
    const q = new URLSearchParams();
    if (params.session_date) q.set("session_date", params.session_date);
    if (params.date_from) q.set("date_from", params.date_from);
    if (params.date_to) q.set("date_to", params.date_to);
    if (params.meal_type) q.set("meal_type", params.meal_type);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 15));
    return messRequestJson<PaginatedResponse<MealSessionRecord>>(
      `/api/mess-backend/meals?${q.toString()}`
    );
  },

  getSessionMenu(sessionId: number): Promise<SessionMenuItemRecord[]> {
    return messRequestJson<SessionMenuItemRecord[]>(
      `/api/mess-backend/meals/${sessionId}/menu`
    );
  },

  listMenuItems(params: { is_active?: string; page_size?: number }): Promise<PaginatedResponse<MenuItemRecord>> {
    const q = new URLSearchParams();
    if (params.is_active) q.set("is_active", params.is_active);
    q.set("page", "1");
    q.set("page_size", String(params.page_size ?? 100));
    return messRequestJson<PaginatedResponse<MenuItemRecord>>(
      `/api/mess-backend/menu-items?${q.toString()}`
    );
  },

  listStudents(params: { search?: string; is_active?: string; page_size?: number }): Promise<PaginatedResponse<StudentRecord>> {
    const q = new URLSearchParams();
    if (params.search) q.set("search", params.search);
    if (params.is_active) q.set("is_active", params.is_active);
    q.set("page", "1");
    q.set("page_size", String(params.page_size ?? 100));
    return messRequestJson<PaginatedResponse<StudentRecord>>(
      `/api/mess-backend/students?${q.toString()}`
    );
  },

  listAttendance(params: {
    session_date?: string;
    session_id?: number;
    meal_type?: MealType | "";
    verification_status?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<AttendanceActivityRecord>> {
    const q = new URLSearchParams();
    if (params.session_date) q.set("session_date", params.session_date);
    if (params.session_id) q.set("session_id", String(params.session_id));
    if (params.meal_type) q.set("meal_type", params.meal_type);
    if (params.verification_status) q.set("verification_status", params.verification_status);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 15));
    return messRequestJson<PaginatedResponse<AttendanceActivityRecord>>(
      `/api/mess-backend/attendance?${q.toString()}`
    );
  },

  getAttendanceSummary(params?: {
    session_date?: string;
    date_from?: string;
    date_to?: string;
  }): Promise<AttendanceSummary> {
    const q = new URLSearchParams();
    if (params?.session_date) q.set("session_date", params.session_date);
    if (params?.date_from) q.set("date_from", params.date_from);
    if (params?.date_to) q.set("date_to", params.date_to);
    const qs = q.toString();
    return messRequestJson<AttendanceSummary>(
      qs ? `/api/mess-backend/attendance/summary?${qs}` : "/api/mess-backend/attendance/summary"
    );
  },

  getReconciliation(params?: {
    session_date?: string;
    session_id?: number;
  }): Promise<ReconciliationReport> {
    const q = new URLSearchParams();
    if (params?.session_date) q.set("session_date", params.session_date);
    if (params?.session_id) q.set("session_id", String(params.session_id));
    const qs = q.toString();
    return messRequestJson<ReconciliationReport>(
      qs ? `/api/mess-backend/attendance/reconciliation?${qs}` : "/api/mess-backend/attendance/reconciliation"
    );
  },

  addManualAttendance(payload: {
    session_id: number;
    student_id: number;
    reason: string;
    verification_status: "verified" | "pending";
  }): Promise<AttendanceActivityRecord> {
    return messRequestJson<AttendanceActivityRecord>("/api/mess-backend/attendance/manual", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  correctAttendance(
    attendanceId: number,
    payload: { verification_status: "verified" | "pending" | "revoked"; reason: string }
  ): Promise<AttendanceActivityRecord> {
    return messRequestJson<AttendanceActivityRecord>(
      `/api/mess-backend/attendance/${attendanceId}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
  },

  listSwipeExceptions(params: {
    session_date?: string;
    meal_type?: MealType | "";
    status?: SwipeExceptionStatus | "";
    resolution_status?: SwipeResolutionStatus | "";
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<SwipeExceptionRecord>> {
    const q = new URLSearchParams();
    if (params.session_date) q.set("session_date", params.session_date);
    if (params.meal_type) q.set("meal_type", params.meal_type);
    if (params.status) q.set("status", params.status);
    if (params.resolution_status) q.set("resolution_status", params.resolution_status);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 10));
    return messRequestJson<PaginatedResponse<SwipeExceptionRecord>>(
      `/api/mess-backend/attendance/swipes/exceptions?${q.toString()}`
    );
  },

  resolveSwipeException(
    swipeId: number,
    payload: { student_id: number; verification_status: "verified" | "pending"; reason: string }
  ): Promise<SwipeExceptionRecord> {
    return messRequestJson<SwipeExceptionRecord>(
      `/api/mess-backend/attendance/swipes/${swipeId}/resolve`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  dismissSwipeException(
    swipeId: number,
    payload: { reason: string }
  ): Promise<SwipeExceptionRecord> {
    return messRequestJson<SwipeExceptionRecord>(
      `/api/mess-backend/attendance/swipes/${swipeId}/dismiss`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  listProduction(params: {
    session_id?: number;
    session_date?: string;
    date_from?: string;
    date_to?: string;
    unit?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<FoodProductionRecord>> {
    const q = new URLSearchParams();
    if (params.session_id) q.set("session_id", String(params.session_id));
    if (params.session_date) q.set("session_date", params.session_date);
    if (params.date_from) q.set("date_from", params.date_from);
    if (params.date_to) q.set("date_to", params.date_to);
    if (params.unit) q.set("unit", params.unit);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 20));
    return messRequestJson<PaginatedResponse<FoodProductionRecord>>(
      `/api/mess-backend/operations/production?${q.toString()}`
    );
  },

  recordProduction(payload: {
    session_menu_item_id: number;
    prepared_quantity: number;
    leftover_quantity: number;
    unit: "kg" | "liters" | "portions";
  }): Promise<FoodProductionRecord> {
    return messRequestJson<FoodProductionRecord>("/api/mess-backend/operations/production", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateProduction(
    productionId: number,
    payload: {
      prepared_quantity?: number;
      leftover_quantity?: number;
      unit?: "kg" | "liters" | "portions";
    }
  ): Promise<FoodProductionRecord> {
    return messRequestJson<FoodProductionRecord>(
      `/api/mess-backend/operations/production/${productionId}`,
      {
        method: "PUT",
        body: JSON.stringify(payload),
      }
    );
  },

  getWasteReport(params?: {
    session_date?: string;
    date_from?: string;
    date_to?: string;
    meal_type?: MealType | "";
  }): Promise<WasteReportSummary> {
    const q = new URLSearchParams();
    if (params?.session_date) q.set("session_date", params.session_date);
    if (params?.date_from) q.set("date_from", params.date_from);
    if (params?.date_to) q.set("date_to", params.date_to);
    if (params?.meal_type) q.set("meal_type", params.meal_type);
    const qs = q.toString();
    return messRequestJson<WasteReportSummary>(
      qs ? `/api/mess-backend/operations/waste-report?${qs}` : "/api/mess-backend/operations/waste-report"
    );
  },

  listFeedback(params: {
    session_date?: string;
    date_from?: string;
    date_to?: string;
    session_id?: number;
    menu_item_id?: number;
    rating?: number;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<FeedbackDetailRecord>> {
    const q = new URLSearchParams();
    if (params.session_date) q.set("session_date", params.session_date);
    if (params.date_from) q.set("date_from", params.date_from);
    if (params.date_to) q.set("date_to", params.date_to);
    if (params.session_id) q.set("session_id", String(params.session_id));
    if (params.menu_item_id) q.set("menu_item_id", String(params.menu_item_id));
    if (params.rating) q.set("rating", String(params.rating));
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 15));
    return messRequestJson<PaginatedResponse<FeedbackDetailRecord>>(
      `/api/mess-backend/feedback?${q.toString()}`
    );
  },

  getFeedbackSummary(params?: {
    date_from?: string;
    date_to?: string;
  }): Promise<FeedbackSummary> {
    const q = new URLSearchParams();
    if (params?.date_from) q.set("date_from", params.date_from);
    if (params?.date_to) q.set("date_to", params.date_to);
    const qs = q.toString();
    return messRequestJson<FeedbackSummary>(
      qs ? `/api/mess-backend/feedback/summary?${qs}` : "/api/mess-backend/feedback/summary"
    );
  },

  getMenuAttendanceFeedbackSummary(params?: {
    date_from?: string;
    date_to?: string;
    meal_type?: MealType | "";
  }): Promise<MenuAttendanceFeedbackSummary> {
    const q = new URLSearchParams();
    if (params?.date_from) q.set("date_from", params.date_from);
    if (params?.date_to) q.set("date_to", params.date_to);
    if (params?.meal_type) q.set("meal_type", params.meal_type);
    const qs = q.toString();
    return messRequestJson<MenuAttendanceFeedbackSummary>(
      qs
        ? `/api/mess-backend/feedback/menu-attendance-summary?${qs}`
        : "/api/mess-backend/feedback/menu-attendance-summary"
    );
  },

  listProcurement(params: {
    search?: string;
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<ProcurementRecord>> {
    const q = new URLSearchParams();
    if (params.search) q.set("search", params.search);
    if (params.date_from) q.set("date_from", params.date_from);
    if (params.date_to) q.set("date_to", params.date_to);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 15));
    return messRequestJson<PaginatedResponse<ProcurementRecord>>(
      `/api/mess-backend/operations/procurement?${q.toString()}`
    );
  },

  getProcurementSummary(params?: {
    date_from?: string;
    date_to?: string;
  }): Promise<ProcurementSummary> {
    const q = new URLSearchParams();
    if (params?.date_from) q.set("date_from", params.date_from);
    if (params?.date_to) q.set("date_to", params.date_to);
    const qs = q.toString();
    return messRequestJson<ProcurementSummary>(
      qs
        ? `/api/mess-backend/operations/procurement/summary?${qs}`
        : "/api/mess-backend/operations/procurement/summary"
    );
  },

  createProcurement(payload: {
    ingredient_name: string;
    quantity: number;
    unit: string;
    supplier?: string | null;
    purchase_date: string;
    total_cost?: number | null;
    notes?: string | null;
  }): Promise<ProcurementRecord> {
    return messRequestJson<ProcurementRecord>("/api/mess-backend/operations/procurement", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateProcurement(
    recordId: number,
    payload: {
      ingredient_name?: string;
      quantity?: number;
      unit?: string;
      supplier?: string;
      purchase_date?: string;
      total_cost?: number | null;
      notes?: string | null;
    }
  ): Promise<ProcurementRecord> {
    return messRequestJson<ProcurementRecord>(
      `/api/mess-backend/operations/procurement/${recordId}`,
      {
        method: "PUT",
        body: JSON.stringify(payload),
      }
    );
  },

  listRecommendations(params: {
    session_id?: number;
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<RecommendationDetailRecord>> {
    const q = new URLSearchParams();
    if (params.session_id) q.set("session_id", String(params.session_id));
    if (params.date_from) q.set("date_from", params.date_from);
    if (params.date_to) q.set("date_to", params.date_to);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 20));
    return messRequestJson<PaginatedResponse<RecommendationDetailRecord>>(
      `/api/mess-backend/recommendations?${q.toString()}`
    );
  },

  generateRecommendations(
    sessionId: number,
    bufferPercentage: number
  ): Promise<RecommendationGenerateResult> {
    return messRequestJson<RecommendationGenerateResult>(
      `/api/mess-backend/recommendations/sessions/${sessionId}/generate`,
      {
        method: "POST",
        body: JSON.stringify({ buffer_percentage: bufferPercentage }),
      }
    );
  },
};
