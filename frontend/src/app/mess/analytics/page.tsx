"use client";

import { useMemo } from "react";

import {
  AnalyticsDashboard,
  type AnalyticsClientAdapter,
} from "@/components/analytics/AnalyticsDashboard";
import { MessShell } from "@/components/mess/MessShell";
import { messClient } from "@/lib/mess-client";

export default function MessAnalyticsPage() {
  const adapter = useMemo<AnalyticsClientAdapter>(
    () => ({
      getAttendanceSummary: (p) => messClient.getAttendanceSummary(p),
      getWasteReport: (p) => messClient.getWasteReport(p),
      listProduction: (p) => messClient.listProduction(p),
      getFeedbackSummary: (p) => messClient.getFeedbackSummary(p),
      getMenuAttendanceFeedbackSummary: (p) =>
        messClient.getMenuAttendanceFeedbackSummary(p),
      listFeedback: (p) => messClient.listFeedback(p),
      getProcurementSummary: (p) => messClient.getProcurementSummary(p),
      listMeals: (p) => messClient.listMeals(p),
      listRecommendations: (p) => messClient.listRecommendations(p),
      generateRecommendations: (id, buf) =>
        messClient.generateRecommendations(id, buf),
    }),
    []
  );

  return (
    <MessShell
      title="Kitchen Operations Analytics"
      subtitle="Meal-wise attendance, dish-wise production vs leftover, student dish feedback & prep planning"
    >
      <AnalyticsDashboard client={adapter} mode="mess" />
    </MessShell>
  );
}
