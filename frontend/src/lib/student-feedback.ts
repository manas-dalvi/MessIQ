import type { EligibleMealSession, FeedbackSubmitPayload } from "./types";

export const MAX_FEEDBACK_COMMENT_LENGTH = 1000;

export const RATING_SCALE_LABELS: Record<number, string> = {
  1: "Poor",
  2: "Fair",
  3: "Good",
  4: "Very Good",
  5: "Excellent",
};

export function validateStudentCode(rawCode: string):
  | { ok: true; studentCode: string }
  | { ok: false; error: string } {
  const trimmed = rawCode.trim();
  if (trimmed.length < 2) {
    return {
      ok: false,
      error: "Enter your student code (at least 2 characters).",
    };
  }
  if (trimmed.length > 50) {
    return {
      ok: false,
      error: "Student code cannot exceed 50 characters.",
    };
  }
  return { ok: true, studentCode: trimmed };
}

export function validateFeedbackSubmission(input: {
  studentCode: string;
  sessionId: number | null | undefined;
  menuItemId: number | null | undefined;
  rating: number | null | undefined;
  comment: string;
}):
  | { ok: true; payload: FeedbackSubmitPayload }
  | { ok: false; error: string } {
  const codeCheck = validateStudentCode(input.studentCode);
  if (!codeCheck.ok) {
    return codeCheck;
  }

  if (!input.sessionId || input.sessionId < 1) {
    return { ok: false, error: "Please select an eligible meal session." };
  }

  if (!input.menuItemId || input.menuItemId < 1) {
    return { ok: false, error: "Invalid dish selection." };
  }

  if (
    input.rating === null ||
    input.rating === undefined ||
    !Number.isInteger(input.rating) ||
    input.rating < 1 ||
    input.rating > 5
  ) {
    return { ok: false, error: "Please select a star rating from 1 to 5." };
  }

  const trimmedComment = input.comment.trim();
  if (trimmedComment.length > MAX_FEEDBACK_COMMENT_LENGTH) {
    return {
      ok: false,
      error: `Comment cannot exceed ${MAX_FEEDBACK_COMMENT_LENGTH} characters.`,
    };
  }

  return {
    ok: true,
    payload: {
      student_code: codeCheck.studentCode,
      session_id: input.sessionId,
      menu_item_id: input.menuItemId,
      rating: input.rating,
      comment: trimmedComment.length > 0 ? trimmedComment : null,
    },
  };
}

export function markDishSubmitted(
  sessions: EligibleMealSession[],
  sessionId: number,
  menuItemId: number
): EligibleMealSession[] {
  return sessions.map((session) => {
    if (session.session_id !== sessionId) return session;
    return {
      ...session,
      dishes: session.dishes.map((dish) =>
        dish.menu_item_id === menuItemId
          ? { ...dish, already_submitted: true }
          : dish
      ),
    };
  });
}

export function formatFeedbackError(status: number, detail?: string): string {
  const cleanDetail = detail?.trim();
  if (status === 409) {
    return cleanDetail || "Feedback has already been submitted for this dish in this meal session.";
  }
  if (status === 404) {
    return cleanDetail || "Student code or meal session was not found.";
  }
  if (status === 403) {
    return (
      cleanDetail ||
      "You are not eligible to submit feedback for this meal session (active account and verified attendance required)."
    );
  }
  if (status === 429) {
    return cleanDetail || "Too many requests. Please wait a moment and try again.";
  }
  if (status === 422) {
    return cleanDetail || "Please check your rating and comment and try again.";
  }
  if (status >= 500) {
    return cleanDetail || "Server error while submitting feedback. Please try again.";
  }
  return cleanDetail || "Unable to submit feedback. Please check your connection and try again.";
}
