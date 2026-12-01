import type {
  AttendanceSummary,
  FeedbackDetailRecord,
  FeedbackSummary,
  FoodProductionRecord,
  MealType,
  PaginatedResponse,
  SessionAttendanceSummaryItem,
  WasteReportSummary,
} from "./types";

export interface PaginatedFetchResult<T> {
  items: T[];
  total: number;
  pagesFetched: number;
  isTruncated: boolean;
}

/**
 * Fetch all pages from a paginated backend endpoint up to a safe page cap.
 * Terminates on empty pages, reaching `total`, reaching `total_pages`, or `maxPages`.
 */
export async function fetchAllPages<T>(
  fetchPage: (page: number, pageSize: number) => Promise<PaginatedResponse<T>>,
  options?: { pageSize?: number; maxPages?: number }
): Promise<PaginatedFetchResult<T>> {
  const pageSize = Math.max(1, Math.min(options?.pageSize ?? 100, 100));
  const maxPages = Math.max(1, options?.maxPages ?? 20);

  const items: T[] = [];
  let total = 0;
  let pagesFetched = 0;

  for (let page = 1; page <= maxPages; page += 1) {
    const res = await fetchPage(page, pageSize);
    pagesFetched += 1;
    total = res.total;

    if (!Array.isArray(res.items) || res.items.length === 0) {
      break;
    }

    items.push(...res.items);

    if (items.length >= res.total || page >= res.total_pages) {
      break;
    }
  }

  return {
    items,
    total,
    pagesFetched,
    isTruncated: items.length < total,
  };
}

export type DatePreset = "today" | "7d" | "30d" | "custom";
export type MeasurementUnit = "kg" | "liters" | "portions";

export interface DailyAttendancePoint {
  date: string;
  total: number;
  breakfast: number;
  lunch: number;
  dinner: number;
}

export interface MealDistributionItem {
  meal_type: MealType;
  count: number;
  percentage: number;
}

export interface DailyWastePoint {
  date: string;
  unit: MeasurementUnit;
  prepared: number;
  leftover: number;
  estimatedConsumed: number;
  wastePercentage: number;
  recordCount: number;
}

export interface DailyFeedbackPoint {
  date: string;
  responseCount: number;
  averageRating: number;
}

export interface OperationalInsight {
  id: string;
  category: "waste" | "feedback" | "attendance";
  severity: "attention" | "info";
  title: string;
  evidence: string;
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function getKolkataDateRange(
  preset: Exclude<DatePreset, "custom">,
  referenceDate: Date = new Date()
): { dateFrom: string; dateTo: string } {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(referenceDate);

  if (preset === "today") {
    return { dateFrom: today, dateTo: today };
  }
  if (preset === "7d") {
    return { dateFrom: addDaysIso(today, -6), dateTo: today };
  }
  return { dateFrom: addDaysIso(today, -29), dateTo: today };
}

export function getPreviousPeriodRange(
  dateFrom: string,
  dateTo: string
): { dateFrom: string; dateTo: string } {
  const [y1, m1, d1] = dateFrom.split("-").map(Number);
  const [y2, m2, d2] = dateTo.split("-").map(Number);
  const startMs = Date.UTC(y1, m1 - 1, d1);
  const endMs = Date.UTC(y2, m2 - 1, d2);
  const spanDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
  return {
    dateFrom: addDaysIso(dateFrom, -spanDays),
    dateTo: addDaysIso(dateFrom, -1),
  };
}

export function buildDailyAttendanceSeries(
  sessions: SessionAttendanceSummaryItem[]
): DailyAttendancePoint[] {
  const byDate = new Map<string, DailyAttendancePoint>();
  for (const s of sessions) {
    const entry = byDate.get(s.session_date) ?? {
      date: s.session_date,
      total: 0,
      breakfast: 0,
      lunch: 0,
      dinner: 0,
    };
    entry.total += s.total_attendance;
    entry[s.meal_type] += s.total_attendance;
    byDate.set(s.session_date, entry);
  }
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function findHighLowAttendanceDays(
  dailySeries: DailyAttendancePoint[]
): { highest: DailyAttendancePoint | null; lowest: DailyAttendancePoint | null } {
  if (dailySeries.length === 0) {
    return { highest: null, lowest: null };
  }
  let highest = dailySeries[0];
  let lowest = dailySeries[0];
  for (const point of dailySeries) {
    if (point.total > highest.total) highest = point;
    if (point.total < lowest.total) lowest = point;
  }
  return { highest, lowest };
}

export function buildMealDistribution(
  summary: AttendanceSummary | null
): MealDistributionItem[] {
  if (!summary) {
    return [
      { meal_type: "breakfast", count: 0, percentage: 0 },
      { meal_type: "lunch", count: 0, percentage: 0 },
      { meal_type: "dinner", count: 0, percentage: 0 },
    ];
  }
  const total = summary.total_unique_attendance;
  const pct = (val: number) =>
    total > 0 ? Number(((val / total) * 100).toFixed(1)) : 0;
  return [
    {
      meal_type: "breakfast",
      count: summary.breakfast_attendance,
      percentage: pct(summary.breakfast_attendance),
    },
    {
      meal_type: "lunch",
      count: summary.lunch_attendance,
      percentage: pct(summary.lunch_attendance),
    },
    {
      meal_type: "dinner",
      count: summary.dinner_attendance,
      percentage: pct(summary.dinner_attendance),
    },
  ];
}

export function buildWasteTrendByUnit(
  records: FoodProductionRecord[],
  unit: MeasurementUnit
): DailyWastePoint[] {
  const map = new Map<
    string,
    { prepared: number; leftover: number; recordCount: number }
  >();
  for (const rec of records) {
    if (rec.unit !== unit) continue;
    const d = rec.session.session_date;
    const cur = map.get(d) ?? { prepared: 0, leftover: 0, recordCount: 0 };
    cur.prepared += Number(rec.prepared_quantity) || 0;
    cur.leftover += Number(rec.leftover_quantity) || 0;
    cur.recordCount += 1;
    map.set(d, cur);
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, vals]) => {
      const estimatedConsumed = Math.max(0, vals.prepared - vals.leftover);
      const wastePercentage =
        vals.prepared > 0 ? (vals.leftover / vals.prepared) * 100 : 0;
      return {
        date,
        unit,
        prepared: Number(vals.prepared.toFixed(2)),
        leftover: Number(vals.leftover.toFixed(2)),
        estimatedConsumed: Number(estimatedConsumed.toFixed(2)),
        wastePercentage: Number(wastePercentage.toFixed(2)),
        recordCount: vals.recordCount,
      };
    });
}

export function summarizeDishRatings(
  byDish: FeedbackSummary["by_dish"]
): {
  topRated: NonNullable<FeedbackSummary["by_dish"]>;
  lowestRated: NonNullable<FeedbackSummary["by_dish"]>;
} {
  if (!byDish || byDish.length === 0) {
    return { topRated: [], lowestRated: [] };
  }
  const sortedDesc = [...byDish].sort(
    (a, b) => Number(b.average_rating) - Number(a.average_rating)
  );
  const sortedAsc = [...byDish].sort(
    (a, b) => Number(a.average_rating) - Number(b.average_rating)
  );
  return {
    topRated: sortedDesc.slice(0, 5),
    lowestRated: sortedAsc.slice(0, 5),
  };
}

export function buildFeedbackTrendByDate(
  items: FeedbackDetailRecord[]
): DailyFeedbackPoint[] {
  const map = new Map<string, { sum: number; count: number }>();
  for (const item of items) {
    const d = item.session.session_date;
    const cur = map.get(d) ?? { sum: 0, count: 0 };
    cur.sum += item.rating;
    cur.count += 1;
    map.set(d, cur);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => ({
      date,
      responseCount: val.count,
      averageRating: Number((val.sum / val.count).toFixed(2)),
    }));
}

export function buildOperationalInsights(input: {
  dateFrom: string;
  dateTo: string;
  attendance: AttendanceSummary | null;
  waste: WasteReportSummary | null;
  feedback: FeedbackSummary | null;
}): OperationalInsight[] {
  const insights: OperationalInsight[] = [];
  const rangeLabel = `${input.dateFrom} to ${input.dateTo}`;

  if (input.waste?.by_dish) {
    const highWaste = [...input.waste.by_dish]
      .filter((d) => Number(d.waste_percentage) >= 20)
      .sort((a, b) => Number(b.waste_percentage) - Number(a.waste_percentage))
      .slice(0, 3);
    for (const d of highWaste) {
      insights.push({
        id: `waste-${d.menu_item_id}-${d.unit}`,
        category: "waste",
        severity: "attention",
        title: `Elevated leftover rate for ${d.menu_item_name} (${d.waste_percentage}%)`,
        evidence: `${d.leftover_quantity} ${d.unit} leftover out of ${d.prepared_quantity} ${d.unit} prepared across ${d.record_count} record(s) (${rangeLabel}).`,
      });
    }
  }

  if (input.waste?.by_unit) {
    for (const u of input.waste.by_unit) {
      insights.push({
        id: `unit-gap-${u.unit}`,
        category: "waste",
        severity: "info",
        title: `${u.unit} production vs. estimated consumption`,
        evidence: `${u.prepared_quantity} ${u.unit} prepared; ${u.estimated_consumed_quantity} ${u.unit} estimated consumed (prepared minus leftover); ${u.leftover_quantity} ${u.unit} leftover (${u.waste_percentage}% waste across ${u.record_count} records, ${rangeLabel}).`,
      });
    }
  }

  if (input.feedback?.by_dish) {
    const lowRated = [...input.feedback.by_dish]
      .filter((d) => Number(d.average_rating) < 3.2 && d.response_count >= 2)
      .sort((a, b) => Number(a.average_rating) - Number(b.average_rating))
      .slice(0, 2);
    for (const d of lowRated) {
      insights.push({
        id: `rating-low-${d.menu_item_id}`,
        category: "feedback",
        severity: "attention",
        title: `Low average student rating for ${d.menu_item_name} (${d.average_rating}/5)`,
        evidence: `Based on ${d.response_count} submitted rating(s) in ${rangeLabel}.`,
      });
    }
  }

  if (input.attendance && input.attendance.sessions.length >= 3) {
    const mean =
      input.attendance.sessions.reduce((acc, s) => acc + s.total_attendance, 0) /
      input.attendance.sessions.length;
    if (mean > 0) {
      const lowSessions = input.attendance.sessions
        .filter((s) => s.total_attendance < mean * 0.6)
        .slice(0, 2);
      for (const s of lowSessions) {
        insights.push({
          id: `att-low-${s.session_id}`,
          category: "attendance",
          severity: "attention",
          title: `Lower attendance on ${s.session_date} (${s.meal_type})`,
          evidence: `${s.total_attendance} canonical attendees recorded vs. period session mean of ${mean.toFixed(1)} (${rangeLabel}).`,
        });
      }
    }
  }

  return insights;
}

export function formatIndianNumber(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatIndianCurrency(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatQuantityWithUnit(
  quantity: number | string | null | undefined,
  unit?: string | null
): string {
  const formatted = formatIndianNumber(quantity);
  if (!unit) return formatted;
  return `${formatted} ${unit}`;
}

export function formatChartDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthIdx = Number.parseInt(parts[1], 10) - 1;
  const day = Number.parseInt(parts[2], 10);
  if (Number.isNaN(monthIdx) || Number.isNaN(day) || monthIdx < 0 || monthIdx > 11) {
    return isoDate;
  }
  return `${day} ${monthNames[monthIdx]}`;
}

export function buildWasteReportCsv(
  waste: WasteReportSummary,
  dateRangeLabel: string
): string {
  const escapeCsv = (val: string | number | null | undefined) => {
    const s = val === null || val === undefined ? "" : String(val);
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lines: string[] = [
    "Date Range,Section,Meal Type,Dish Name,Unit,Prepared Qty,Est. Consumed Qty (Derived),Leftover Qty,Waste %,Attendance Count,Waste Per Attendee",
  ];
  for (const u of waste.by_unit) {
    lines.push(
      [
        dateRangeLabel,
        "Unit Summary",
        "",
        "",
        u.unit,
        u.prepared_quantity,
        u.estimated_consumed_quantity,
        u.leftover_quantity,
        u.waste_percentage,
        u.total_session_attendance,
        u.average_waste_per_attendee ?? "",
      ]
        .map(escapeCsv)
        .join(",")
    );
  }
  for (const m of waste.by_meal ?? []) {
    lines.push(
      [
        dateRangeLabel,
        "Meal Breakdown",
        m.meal_type,
        "",
        m.unit,
        m.prepared_quantity,
        m.estimated_consumed_quantity,
        m.leftover_quantity,
        m.waste_percentage,
        m.attendance_count,
        m.waste_per_attendee ?? "",
      ]
        .map(escapeCsv)
        .join(",")
    );
  }
  for (const d of waste.by_dish ?? []) {
    lines.push(
      [
        dateRangeLabel,
        "Dish Breakdown",
        "",
        d.menu_item_name,
        d.unit,
        d.prepared_quantity,
        d.estimated_consumed_quantity,
        d.leftover_quantity,
        d.waste_percentage,
        d.attendance_count ?? "",
        d.waste_per_attendee ?? "",
      ]
        .map(escapeCsv)
        .join(",")
    );
  }
  return lines.join("\n");
}

