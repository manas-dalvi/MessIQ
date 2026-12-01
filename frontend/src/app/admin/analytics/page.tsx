"use client";

import { useMemo } from "react";

import { AdminShell } from "@/components/admin/AdminShell";
import {
  AnalyticsDashboard,
  type AnalyticsClientAdapter,
} from "@/components/analytics/AnalyticsDashboard";
import { apiClient } from "@/lib/api-client";

export default function AdminAnalyticsPage() {
  const adapter = useMemo<AnalyticsClientAdapter>(
    () => ({
      getAttendanceSummary: (p) => apiClient.getAttendanceSummary(p),
      getWasteReport: (p) => apiClient.getWasteReport(p),
      listProduction: (p) => apiClient.listProduction(p),
      getFeedbackSummary: (p) => apiClient.getFeedbackSummary(p),
      getMenuAttendanceFeedbackSummary: (p) =>
        apiClient.getMenuAttendanceFeedbackSummary(p),
      listFeedback: (p) => apiClient.listFeedback(p),
      getProcurementSummary: (p) => apiClient.getProcurementSummary(p),
      listMeals: (p) => apiClient.listMealSessions(p),
      listRecommendations: (p) => apiClient.listRecommendations(p),
      generateRecommendations: (id, buf) =>
        apiClient.generateRecommendations(id, buf),
    }),
    []
  );

  return (
    <AdminShell
      title="Strategic Hostel Analytics"
      subtitle="Executive attendance performance, procurement expenditure, waste impact & student satisfaction trends"
    >
      <AnalyticsDashboard client={adapter} mode="admin" />
    </AdminShell>
  );
}
