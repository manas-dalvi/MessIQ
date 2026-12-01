import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  MAX_FEEDBACK_COMMENT_LENGTH,
  formatFeedbackError,
  markDishSubmitted,
  validateFeedbackSubmission,
  validateStudentCode,
} from "./student-feedback.ts";
import type { EligibleMealSession } from "./types.ts";

describe("student feedback validation & payload mapping", () => {
  it("validates student code length and trims whitespace", () => {
    assert.deepEqual(validateStudentCode("  SYN0001  "), {
      ok: true,
      studentCode: "SYN0001",
    });
    assert.equal(validateStudentCode(" A ").ok, false);
    assert.equal(validateStudentCode("x".repeat(51)).ok, false);
  });

  it("requires a 1-5 integer rating and maps optional comments cleanly", () => {
    const missingRating = validateFeedbackSubmission({
      studentCode: "SYN0001",
      sessionId: 10,
      menuItemId: 4,
      rating: null,
      comment: "Good food",
    });
    assert.equal(missingRating.ok, false);

    const outOfRange = validateFeedbackSubmission({
      studentCode: "SYN0001",
      sessionId: 10,
      menuItemId: 4,
      rating: 6,
      comment: "",
    });
    assert.equal(outOfRange.ok, false);

    const validBlankComment = validateFeedbackSubmission({
      studentCode: " SYN0001 ",
      sessionId: 10,
      menuItemId: 4,
      rating: 5,
      comment: "   ",
    });
    assert.deepEqual(validBlankComment, {
      ok: true,
      payload: {
        student_code: "SYN0001",
        session_id: 10,
        menu_item_id: 4,
        rating: 5,
        comment: null,
      },
    });

    const validWithComment = validateFeedbackSubmission({
      studentCode: "SYN0001",
      sessionId: 10,
      menuItemId: 4,
      rating: 4,
      comment: "  Hot and well spiced  ",
    });
    assert.deepEqual(validWithComment, {
      ok: true,
      payload: {
        student_code: "SYN0001",
        session_id: 10,
        menu_item_id: 4,
        rating: 4,
        comment: "Hot and well spiced",
      },
    });
  });

  it("rejects comments exceeding backend max length (1000)", () => {
    const tooLong = validateFeedbackSubmission({
      studentCode: "SYN0001",
      sessionId: 10,
      menuItemId: 4,
      rating: 3,
      comment: "a".repeat(MAX_FEEDBACK_COMMENT_LENGTH + 1),
    });
    assert.equal(tooLong.ok, false);
  });
});

describe("session/dish state & error handling", () => {
  it("marks only the submitted dish in the matching session as already_submitted", () => {
    const sessions: EligibleMealSession[] = [
      {
        session_id: 1,
        session_date: "2026-11-25",
        meal_type: "lunch",
        start_time: "12:30:00",
        end_time: "14:30:00",
        dishes: [
          {
            menu_item_id: 101,
            name: "Paneer Butter Masala",
            category: "Main course",
            display_order: 1,
            already_submitted: false,
          },
          {
            menu_item_id: 102,
            name: "Jeera Rice",
            category: "Rice",
            display_order: 2,
            already_submitted: false,
          },
        ],
      },
      {
        session_id: 2,
        session_date: "2026-11-25",
        meal_type: "dinner",
        start_time: "19:30:00",
        end_time: "21:30:00",
        dishes: [
          {
            menu_item_id: 101,
            name: "Paneer Butter Masala",
            category: "Main course",
            display_order: 1,
            already_submitted: false,
          },
        ],
      },
    ];

    const updated = markDishSubmitted(sessions, 1, 101);
    assert.equal(updated[0].dishes[0].already_submitted, true);
    assert.equal(updated[0].dishes[1].already_submitted, false);
    assert.equal(updated[1].dishes[0].already_submitted, false);
  });

  it("formats duplicate (409), missing attendance/inactive (403), not found (404), and server errors", () => {
    assert.match(formatFeedbackError(409), /already been submitted/i);
    assert.match(
      formatFeedbackError(403, "Eligible attendance record required to submit feedback for this session"),
      /Eligible attendance record required/i
    );
    assert.match(formatFeedbackError(404, "Student not found"), /Student not found/i);
    assert.match(formatFeedbackError(429), /Too many requests/i);
    assert.match(formatFeedbackError(500), /Server error/i);
  });
});
