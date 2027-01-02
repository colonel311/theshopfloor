export { miniaturesIndustry } from "../data/miniatures";
export {
  createSim,
  simulateMonth,
  advanceDay,
  continueToNextMonth,
  planFor,
  dailyOvertimeMinutes,
  dailyCapacity,
} from "./engine";
export {
  REGULAR_HOUR_COUNT,
  playbackTickCount,
  cumulativeThroughTick,
  timelineTotals,
} from "./dayTimeline";
export type { DayTimeline, HourTick, HourTickStatus } from "./dayTimeline";
export { computeDayEnd } from "./dayPlayback";
export type { SimCreateOptions } from "./events";
export {
  setPackagingResponse,
  shouldShowPackagingPanel,
  defaultPackagingResponse,
  packagingResponseActive,
  packPressureRatio,
} from "./events";
export type { PackagingResponseId } from "./events";
export type { SecondKitResponseId, QualityReturnsResponseId } from "../data/events";
export {
  retailerPackagingEvent,
  distributorSecondKitEvent,
  qualityReturnsCrisisEvent,
} from "../data/events";
export {
  setSecondKitResponse,
  shouldShowSecondKitPanel,
  captainLineActive,
  kitCountForChangeover,
} from "./secondKit";
export {
  setQualityReturnsResponse,
  shouldShowQualityReturnsPanel,
  qualityReturnsActive,
  reworkShareFromPlan,
  defaultQualityReturnsResponse,
} from "./qualityReturns";
export {
  applyWeekPlan,
  defaultWeekPlan,
  defaultCrew,
  unassignedCrew,
  crewAssignmentComplete,
  stagedAtMold,
  effectiveCrewAvailability,
  crewAvailability,
  shiftCrewToMold,
  setMachinePace,
  setScrapBias,
  setMaintenanceDefer,
  commitOvertimeWeeks,
  commitPendingOvertimeAtRunWeek,
  commitPendingCrewAtRunWeek,
  emptyPendingCrewPlan,
  emptyPendingOvertimePlan,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
  weeklyOvertimeMinutes,
  processWeekEndOvertime,
  DEFAULT_OVERTIME_MINUTES_PER_WEEK,
  OVERTIME_MORALE_TUNING,
  overtimeCommitMoraleHit,
  paceSnapshot,
} from "./player";
export { standardCostCard } from "./costing";
export { changeoverMinutes, closeWeek, shipAgainstDue, weekDue } from "./schedule";
export { deriveStarvation } from "./starvation";
export {
  FloorTweakLockedError,
  allowedPlayerInputs,
  assertFloorTweaksAllowed,
  buildSceneModel,
  floorTweaksAllowed,
  isMidWeek,
  isPlayerInputAllowed,
  projectWeekBoard,
  weekPlanInputsAllowed,
  zoomSceneForPhase,
} from "./scene";
export {
  defaultZoomProgress,
  hireShiftLead,
  investSystemHabit,
  habitCount,
  projectZoomProgress,
  boardSceneAllowed,
  effectivePlaybackScene,
  weeklyZoomUnlocked,
  rollingAverageUnlockSatisfied,
  deriveBoardEarnedAtTierZero,
  grandfatherBoardEarned,
  applyWeekCloseZoomProgress,
  resetPlaybackZoomForWeek,
  zoomInToFloor,
  zoomOutToBoard,
} from "./zoomProgress";
export {
  SCORECARD_PROGRESSION_TUNING,
  SCORECARD_ROLLING_WINDOW_WEEKS,
  SCORECARD_TARGET_ROWS,
  scorecardTargetsForTier,
} from "../data/scorecardTargets";
export {
  weekCloseMetrics,
  rollingMetricAverages,
  appendWeekMetricHistory,
  weekBeatsTierTargets,
  weekSavedByOverdrive,
  uncappedWeekCloseScheduleRatio,
} from "./weekScorecardMetrics";
export {
  projectRollingWindow,
  projectLastClosedWeek,
  projectZoomReviewActions,
} from "./weekReviewProjection";
export {
  guardBuyHabit,
  guardHireShiftLead,
  guardZoomIn,
  guardZoomOut,
  ZoomActionBlockedError,
  type RollingWindowProjection,
  type LastClosedWeekProjection,
  type ZoomReviewActionProjection,
  type ZoomReviewBlockedReason,
  type AvailableHabitProjection,
} from "./zoomActionGuards";
export {
  weekMetricSampleWithoutOverdriveCredit,
} from "./weekScorecardMetrics";
export {
  MORALE_EFFECTS,
  ZOOM_PROGRESSION_COSTS,
  applyDailyMoraleRecovery,
  dailyMoraleRecoveryDelta,
  moraleThroughputMultiplier,
} from "./moraleEffects";
export { postAbnormalIdleLaborMinutes } from "./abnormalIdleLabor";
export {
  ABSENTEEISM_TUNING,
  emptyCrewAbsentToday,
  presentCrewAtMold,
  presentCrewAtPack,
  rollCrewAbsenteeism,
} from "./absenteeism";
export {
  WEEK_SCORECARD_TUNING,
  isMostlyGreen,
  isMostlyRed,
  weekPerformanceScorecard,
  weekScorecardFromWeekClose,
} from "./weekScorecard";
export {
  gameDaysPerMonth,
  SEVERANCE_BASE_WEEKS,
  SEVERANCE_MAX_WEEKS,
  severanceWeeksForTenure,
  shiftLeadTenureMonths,
  shiftLeadWeeklyPayCents,
  zoomInSeveranceCents,
} from "./zoomInPenalty";
export type { PlaybackZoomScene, ZoomProgressState } from "./types";
export type {
  GamePhase,
  PlayerInputId,
  SceneModel,
  WeekBoardView,
  ZoomScene,
  ZoomTransition,
} from "./scene";
export { projectDebug, projectFloor } from "./views";
export {
  assertMonthEndPhysicalNoMoneyLeak,
  MONTH_END_PHYSICAL_FIELD_KEYS,
  projectMonthEndPhysical,
} from "./monthReview";
export type { MonthEndPhysicalView, MonthWeekPhysicalRow } from "./monthReview";
export { balances, journalImbalance, trialBalanceTotals } from "./ledger";
export {
  assertBridgeTies,
  assertLedgerTies,
  assertWeekCloseCashIdentity,
  inventoryLedgerCents,
} from "./statements";
export {
  packLaborMinutesPerKit,
  packLaborMinutesPool,
  packLaborShare,
  dailyPackCapacity,
} from "./events";
export {
  WEEK_MAKE_SHORTFALL_THRESHOLD,
  WeekPlanLockedError,
  assertWeekPlanEditable,
  isWeekPlanLocked,
  estimateWeeklyMakeKits,
  makeTargetShortfallWarning,
} from "./weekPlan";
export { forecastWeek, simulateExpectedPlanningWeek } from "./weekForecast";
export type { WeekForecast, WeekForecastBottleneck, WeekForecastDay } from "./weekForecast";
export type { SimRandomness, SimDayDiagnostic, ProductionLimiter } from "./types";
export { rawInventoryUnits } from "./costing";
export { unitsToCents } from "./money";
export type { FloorView, DebugView } from "./views";
export type { SimState, StrategyId, MonthClose, PendingCrewPlan, PendingOvertimePlan } from "./types";
export {
  SAVE_FORMAT_VERSION,
  deserializeGame,
  deserializeSimState,
  industryForId,
  parsePersistedGame,
  persistGameThroughJson,
  serializeGame,
  serializeSimState,
  validatePersistedGameV1,
} from "./persistence";
export type { PersistedGameV1, PersistedSimV1 } from "./persistence";
