import type {
  AdminRole,
  AttendanceActivityRecord,
  AttendanceSummary,
  AuthenticatedUser,
  FeedbackSummary,
  FoodProductionRecord,
  MealSessionCreatePayload,
  MealSessionRecord,
  MealSessionUpdatePayload,
  MealType,
  MenuAttendanceFeedbackSummary,
  MenuItemCreatePayload,
  MenuItemRecord,
  MenuItemUpdatePayload,
  PaginatedResponse,
  ProcurementSummary,
  SessionMenuAssignItem,
  SessionMenuItemRecord,
  StaffCreatePayload,
  StaffRecord,
  StaffUpdatePayload,
  StudentCreatePayload,
  StudentRecord,
  StudentUpdatePayload,
  WasteReportSummary,
} from "@/lib/types";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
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

export const apiClient = {
  login(email: string, password: string): Promise<{ user: AuthenticatedUser }> {
    return requestJson<{ user: AuthenticatedUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },

  me(): Promise<{ user: AuthenticatedUser }> {
    return requestJson<{ user: AuthenticatedUser }>("/api/auth/me");
  },

  logout(): Promise<{ message: string }> {
    return requestJson<{ message: string }>("/api/auth/logout", {
      method: "POST",
    });
  },

  listStudents(params: {
    search?: string;
    year?: string;
    department?: string;
    is_active?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<StudentRecord>> {
    const q = new URLSearchParams();
    if (params.search) q.set("search", params.search);
    if (params.year) q.set("year", params.year);
    if (params.department) q.set("department", params.department);
    if (params.is_active) q.set("is_active", params.is_active);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 15));
    return requestJson<PaginatedResponse<StudentRecord>>(`/api/backend/students?${q.toString()}`);
  },

  createStudent(payload: StudentCreatePayload): Promise<StudentRecord> {
    return requestJson<StudentRecord>("/api/backend/students", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateStudent(studentId: number, payload: StudentUpdatePayload): Promise<StudentRecord> {
    return requestJson<StudentRecord>(`/api/backend/students/${studentId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  updateStudentStatus(studentId: number, isActive: boolean): Promise<StudentRecord> {
    return requestJson<StudentRecord>(`/api/backend/students/${studentId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: isActive }),
    });
  },

  listStaff(params: {
    search?: string;
    role?: string;
    is_active?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<StaffRecord>> {
    const q = new URLSearchParams();
    if (params.search) q.set("search", params.search);
    if (params.role) q.set("role", params.role);
    if (params.is_active) q.set("is_active", params.is_active);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 15));
    return requestJson<PaginatedResponse<StaffRecord>>(`/api/backend/staff?${q.toString()}`);
  },

  createStaff(payload: StaffCreatePayload): Promise<StaffRecord> {
    return requestJson<StaffRecord>("/api/backend/staff", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateStaff(staffId: number, payload: StaffUpdatePayload): Promise<StaffRecord> {
    return requestJson<StaffRecord>(`/api/backend/staff/${staffId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  updateStaffStatus(staffId: number, isActive: boolean): Promise<StaffRecord> {
    return requestJson<StaffRecord>(`/api/backend/staff/${staffId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: isActive }),
    });
  },

  updateStaffRole(staffId: number, role: AdminRole): Promise<StaffRecord> {
    return requestJson<StaffRecord>(`/api/backend/staff/${staffId}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    });
  },

  listMenuItems(params: {
    search?: string;
    category?: string;
    is_active?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<MenuItemRecord>> {
    const q = new URLSearchParams();
    if (params.search) q.set("search", params.search);
    if (params.category) q.set("category", params.category);
    if (params.is_active) q.set("is_active", params.is_active);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 15));
    return requestJson<PaginatedResponse<MenuItemRecord>>(`/api/backend/menu-items?${q.toString()}`);
  },

  createMenuItem(payload: MenuItemCreatePayload): Promise<MenuItemRecord> {
    return requestJson<MenuItemRecord>("/api/backend/menu-items", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateMenuItem(itemId: number, payload: MenuItemUpdatePayload): Promise<MenuItemRecord> {
    return requestJson<MenuItemRecord>(`/api/backend/menu-items/${itemId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  updateMenuItemStatus(itemId: number, isActive: boolean): Promise<MenuItemRecord> {
    return requestJson<MenuItemRecord>(`/api/backend/menu-items/${itemId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: isActive }),
    });
  },

  listMealSessions(params: {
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
    return requestJson<PaginatedResponse<MealSessionRecord>>(`/api/backend/meals?${q.toString()}`);
  },

  createMealSession(payload: MealSessionCreatePayload): Promise<MealSessionRecord> {
    return requestJson<MealSessionRecord>("/api/backend/meals", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateMealSession(
    sessionId: number,
    payload: MealSessionUpdatePayload
  ): Promise<MealSessionRecord> {
    return requestJson<MealSessionRecord>(`/api/backend/meals/${sessionId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  getSessionMenu(sessionId: number): Promise<SessionMenuItemRecord[]> {
    return requestJson<SessionMenuItemRecord[]>(`/api/backend/meals/${sessionId}/menu`);
  },

  assignSessionMenu(
    sessionId: number,
    items: SessionMenuAssignItem[]
  ): Promise<SessionMenuItemRecord[]> {
    return requestJson<SessionMenuItemRecord[]>(`/api/backend/meals/${sessionId}/menu`, {
      method: "POST",
      body: JSON.stringify({ items }),
    });
  },

  removeSessionMenuItem(sessionId: number, itemId: number): Promise<{ message: string }> {
    return requestJson<{ message: string }>(
      `/api/backend/meals/${sessionId}/menu/${itemId}/remove`,
      {
        method: "POST",
        body: JSON.stringify({}),
      }
    );
  },

  listMealsByDate(sessionDate: string): Promise<PaginatedResponse<MealSessionRecord>> {
    const q = new URLSearchParams({
      session_date: sessionDate,
      page: "1",
      page_size: "10",
    });
    return requestJson<PaginatedResponse<MealSessionRecord>>(`/api/backend/meals?${q.toString()}`);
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
    return requestJson<AttendanceSummary>(
      qs ? `/api/backend/attendance/summary?${qs}` : "/api/backend/attendance/summary"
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
    return requestJson<WasteReportSummary>(
      qs ? `/api/backend/operations/waste-report?${qs}` : "/api/backend/operations/waste-report"
    );
  },

  listRecentAttendance(limit = 5): Promise<PaginatedResponse<AttendanceActivityRecord>> {
    return requestJson<PaginatedResponse<AttendanceActivityRecord>>(
      `/api/backend/attendance?page=1&page_size=${limit}`
    );
  },

  listRecentProduction(limit = 5): Promise<PaginatedResponse<FoodProductionRecord>> {
    return requestJson<PaginatedResponse<FoodProductionRecord>>(
      `/api/backend/operations/production?page=1&page_size=${limit}`
    );
  },

  listProduction(params: {
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<FoodProductionRecord>> {
    const q = new URLSearchParams();
    if (params.date_from) q.set("date_from", params.date_from);
    if (params.date_to) q.set("date_to", params.date_to);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 100));
    return requestJson<PaginatedResponse<FoodProductionRecord>>(
      `/api/backend/operations/production?${q.toString()}`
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
    return requestJson<FeedbackSummary>(
      qs ? `/api/backend/feedback/summary?${qs}` : "/api/backend/feedback/summary"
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
    return requestJson<MenuAttendanceFeedbackSummary>(
      qs
        ? `/api/backend/feedback/menu-attendance-summary?${qs}`
        : "/api/backend/feedback/menu-attendance-summary"
    );
  },

  listFeedback(params: {
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<import("./types").FeedbackDetailRecord>> {
    const q = new URLSearchParams();
    if (params.date_from) q.set("date_from", params.date_from);
    if (params.date_to) q.set("date_to", params.date_to);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 50));
    return requestJson<PaginatedResponse<import("./types").FeedbackDetailRecord>>(
      `/api/backend/feedback?${q.toString()}`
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
    return requestJson<ProcurementSummary>(
      qs ? `/api/backend/operations/procurement/summary?${qs}` : "/api/backend/operations/procurement/summary"
    );
  },

  listRecommendations(params: {
    session_id?: number;
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<import("./types").RecommendationDetailRecord>> {
    const q = new URLSearchParams();
    if (params.session_id) q.set("session_id", String(params.session_id));
    if (params.date_from) q.set("date_from", params.date_from);
    if (params.date_to) q.set("date_to", params.date_to);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 50));
    return requestJson<PaginatedResponse<import("./types").RecommendationDetailRecord>>(
      `/api/backend/recommendations?${q.toString()}`
    );
  },

  generateRecommendations(
    sessionId: number,
    bufferPercentage: number
  ): Promise<import("./types").RecommendationGenerateResult> {
    return requestJson<import("./types").RecommendationGenerateResult>(
      `/api/backend/recommendations/sessions/${sessionId}/generate`,
      {
        method: "POST",
        body: JSON.stringify({ buffer_percentage: bufferPercentage }),
      }
    );
  },
};
