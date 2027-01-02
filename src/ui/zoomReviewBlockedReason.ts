import type { ZoomReviewBlockedReason } from "../sim/zoomActionGuards";

const MESSAGES: Record<ZoomReviewBlockedReason, string> = {
  run_inactive: "Finish or start a run first",
  month_review_pending: "Finish month review first",
  week_plan_locked: "Week is running",
  wrong_scene: "Not available here",
  systems_blocked: "Cash guardrail holds new work",
  already_hired: "Shift lead already hired",
  habit_already_owned: "Habit already owned",
  weekly_zoom_locked: "Need shift lead and habits first",
  already_on_floor: "Already on the floor",
  floor_burnout: "Crew is burned out",
};

export function blockedReasonPlainText(
  reason: ZoomReviewBlockedReason | null | undefined,
): string | null {
  if (!reason) {
    return null;
  }
  return MESSAGES[reason] ?? null;
}