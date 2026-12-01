export type AdminRole = "admin" | "mess_staff";

export interface AuthenticatedUser {
  id: number;
  email: string;
  name: string;
  role: AdminRole;
  is_active: boolean;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface StudentRecord {
  id: number;
  student_code: string;
  card_uid: string | null;
  name: string;
  department: string;
  year: number;
  email: string | null;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StudentCreatePayload {
  student_code: string;
  name: string;
  department: string;
  year: number;
  email?: string | null;
  phone?: string | null;
  is_active: boolean;
}

export interface StudentUpdatePayload {
  student_code?: string;
  name?: string;
  department?: string;
  year?: number;
  email?: string | null;
  phone?: string | null;
}

export interface StudentStatusPayload {
  is_active: boolean;
}

export interface StaffRecord {
  id: number;
  name: string;
  email: string;
  role: AdminRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StaffCreatePayload {
  name: string;
  email: string;
  password: string;
  role: "mess_staff";
  is_active: boolean;
}

export interface StaffUpdatePayload {
  name?: string;
  email?: string;
}

export interface StaffStatusPayload {
  is_active: boolean;
}

export interface StaffRolePayload {
  role: AdminRole;
}

export interface MenuItemRecord {
  id: number;
  name: string;
  category: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MenuItemCreatePayload {
  name: string;
  category: string;
  description?: string | null;
  is_active: boolean;
}

export interface MenuItemUpdatePayload {
  name?: string;
  category?: string;
  description?: string | null;
}

export type MealType = "breakfast" | "lunch" | "dinner";

export interface MealSessionRecord {
  id: number;
  session_date: string;
  meal_type: MealType;
  start_time: string | null;
  end_time: string | null;
  notes: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface MealSessionCreatePayload {
  session_date: string;
  meal_type: MealType;
  start_time?: string | null;
  end_time?: string | null;
  notes?: string | null;
}

export interface MealSessionUpdatePayload {
  session_date?: string;
  meal_type?: MealType;
  start_time?: string | null;
  end_time?: string | null;
  notes?: string | null;
}

export interface SessionMenuAssignItem {
  menu_item_id: number;
  display_order: number;
}

export interface SessionMenuItemRecord {
  id: number;
  session_id: number;
  menu_item_id: number;
  display_order: number;
  created_at: string;
  menu_item: MenuItemRecord;
}

export interface SessionAttendanceSummaryItem {
  session_id: number;
  session_date: string;
  meal_type: MealType;
  total_attendance: number;
  swipe_attendance: number;
  manual_attendance: number;
  adjusted_attendance: number;
}

export interface AttendanceSummary {
  total_unique_attendance: number;
  breakfast_attendance: number;
  lunch_attendance: number;
  dinner_attendance: number;
  swipe_attendance: number;
  manual_attendance: number;
  adjusted_attendance: number;
  sessions: SessionAttendanceSummaryItem[];
}

export interface AttendanceActivityRecord {
  id: number;
  session_id: number;
  student_id: number;
  source: "swipe" | "manual" | "adjusted";
  verification_status: "verified" | "pending" | "revoked";
  recorded_at: string;
  student: {
    id: number;
    student_code: string;
    name: string;
  };
  session: {
    id: number;
    session_date: string;
    meal_type: MealType;
  };
}

export interface FoodProductionRecord {
  id: number;
  session_menu_item_id: number;
  prepared_quantity: string;
  leftover_quantity: string;
  estimated_consumed_quantity: string;
  waste_percentage: string;
  unit: "kg" | "liters" | "portions";
  recorded_at: string;
  menu_item: {
    id: number;
    name: string;
    category: string;
  };
  session: {
    id: number;
    session_date: string;
    meal_type: MealType;
  };
}

export interface UnitWasteSummary {
  unit: "kg" | "liters" | "portions";
  record_count: number;
  prepared_quantity: string;
  leftover_quantity: string;
  estimated_consumed_quantity: string;
  waste_percentage: string;
  total_session_attendance: number;
  average_waste_per_attendee: string | null;
}

export interface DishWasteItem {
  menu_item_id: number;
  menu_item_name: string;
  category: string;
  unit: "kg" | "liters" | "portions";
  record_count: number;
  prepared_quantity: string;
  leftover_quantity: string;
  estimated_consumed_quantity: string;
  waste_percentage: string;
  attendance_count?: number;
  waste_per_attendee?: string | null;
}

export interface MealWasteItem {
  meal_type: MealType;
  unit: "kg" | "liters" | "portions";
  record_count: number;
  prepared_quantity: string;
  leftover_quantity: string;
  estimated_consumed_quantity: string;
  waste_percentage: string;
  attendance_count: number;
  waste_per_attendee: string | null;
}

export interface WasteReportSummary {
  total_records: number;
  by_unit: UnitWasteSummary[];
  by_dish?: DishWasteItem[];
  by_meal?: MealWasteItem[];
}

export interface FeedbackSummary {
  total_responses: number;
  average_rating: string | null;
  unique_students_responded: number;
  unique_sessions_covered: number;
  rating_distribution?: Array<{
    rating: number;
    count: number;
    percentage: string;
  }>;
  by_dish?: Array<{
    menu_item_id: number;
    menu_item_name: string;
    category: string;
    response_count: number;
    average_rating: string;
  }>;
  by_meal?: Array<{
    meal_type: MealType;
    response_count: number;
    average_rating: string;
  }>;
}

export interface MenuAttendanceFeedbackItem {
  menu_item_id: number;
  menu_item_name: string;
  category: string;
  sessions_served: number;
  total_attendance: number;
  feedback_count: number;
  response_rate_pct: string;
  average_rating: string | null;
}

export interface MenuAttendanceFeedbackSummary {
  denominator_note: string;
  items: MenuAttendanceFeedbackItem[];
}

export interface FeedbackDetailRecord {
  id: number;
  student_id: number;
  session_id: number;
  menu_item_id: number;
  rating: number;
  comment: string | null;
  submitted_at: string;
  student: {
    id: number;
    student_code: string;
    name: string;
    department: string;
    year: number;
  };
  session: {
    id: number;
    session_date: string;
    meal_type: MealType;
  };
  menu_item: {
    id: number;
    name: string;
    category: string;
  };
}

export interface ReconciliationReport {
  total_swipes: number;
  accepted_swipes: number;
  failed_swipes: number;
  duplicate_swipes: number;
  unmapped_swipes: number;
  canonical_attendance: number;
  manual_attendance: number;
  unresolved_attempts: number;
  sessions: Array<{
    session_id: number;
    session_date: string;
    meal_type: MealType;
    total_swipes: number;
    accepted_swipes: number;
    failed_swipes: number;
    duplicate_swipes: number;
    unmapped_swipes: number;
    canonical_attendance: number;
    manual_attendance: number;
    unresolved_attempts: number;
  }>;
}

export type SwipeExceptionStatus = "failed" | "unmapped";
export type SwipeResolutionStatus = "pending" | "reconciled" | "dismissed";

export interface SwipeExceptionRecord {
  id: number;
  card_reference: string | null;
  student_id: number | null;
  session_id: number | null;
  status: SwipeExceptionStatus;
  reason: string | null;
  source: string;
  swiped_at: string;
  created_at: string;
  resolution_status: SwipeResolutionStatus;
  resolved_at: string | null;
  resolved_by_id: number | null;
  resolved_by: {
    id: number;
    name: string;
    email: string;
  } | null;
  resolution_reason: string | null;
  reconciled_attendance_id: number | null;
  student: {
    id: number;
    student_code: string;
    name: string;
    department: string;
    year: number;
    is_active: boolean;
  } | null;
  session: {
    id: number;
    session_date: string;
    meal_type: MealType;
  } | null;
}

export interface ProcurementRecord {
  id: number;
  ingredient_name: string;
  quantity: string;
  unit: string;
  supplier: string;
  purchase_date: string;
  total_cost: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecommendationDetailRecord {
  id: number;
  session_menu_item_id: number;
  session_id: number;
  session_date: string;
  meal_type: MealType;
  menu_item_id: number;
  menu_item_name: string;
  category: string;
  recommended_quantity: string;
  unit: string;
  actual_prepared_quantity: string | null;
  actual_unit: string | null;
  buffer_percentage: string;
  historical_basis: string;
  generated_at: string;
}

export interface RecommendationGenerateResult {
  session_id: number;
  session_date: string;
  meal_type: MealType;
  generated_count: number;
  updated_count: number;
  insufficient_history_count: number;
  items: Array<{
    session_menu_item_id: number;
    menu_item_id: number;
    menu_item_name: string;
    status: "generated" | "updated" | "insufficient_history";
    recommendation_id: number | null;
    recommended_quantity: string | null;
    unit: string | null;
    buffer_percentage: string | null;
    historical_basis: string;
  }>;
}

export interface ProcurementSummary {
  total_records: number;
  total_cost: string | null;
  by_ingredient?: Array<{
    ingredient_name: string;
    unit: string;
    record_count: number;
    total_quantity: string;
    total_cost: string | null;
  }>;
  by_supplier?: Array<{
    supplier: string;
    record_count: number;
    total_cost: string | null;
  }>;
  by_date?: Array<{
    purchase_date: string;
    record_count: number;
    total_cost: string | null;
  }>;
}

export interface EligibleDishItem {
  menu_item_id: number;
  name: string;
  category: string;
  display_order: number;
  already_submitted: boolean;
}

export interface EligibleMealSession {
  session_id: number;
  session_date: string;
  meal_type: MealType;
  start_time: string | null;
  end_time: string | null;
  dishes: EligibleDishItem[];
}

export interface EligibleSessionsResponse {
  student_code: string;
  sessions: EligibleMealSession[];
}

export interface FeedbackSubmitPayload {
  student_code: string;
  session_id: number;
  menu_item_id: number;
  rating: number;
  comment: string | null;
}

export interface FeedbackPublicResponse {
  id: number;
  session_id: number;
  menu_item_id: number;
  rating: number;
  comment: string | null;
  submitted_at: string;
}
