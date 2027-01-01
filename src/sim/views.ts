import {
  cumulativeAtPlaybackPosition,
  cumulativeThroughTick,
  type DayTimeline,
} from "./dayTimeline";
import { unitsToCents, type Cents } from "./money";
import { packPressureRatio } from "./events";
import { paceSnapshot } from "./player";
import { routingSnapshot } from "./qualityReturns";
import type { SimState, WeekResult } from "./types";

export interface FloorView {
  readonly weekIndex: number;
  readonly dayIndex: number;
  readonly dayLabel: string;
  readonly scheduleKits: number;
  readonly monthSchedule: readonly number[];
  readonly backlogIn: number;
  readonly backlogOut: number;
  readonly dueKits: number;
  readonly shippedKits: number;
  readonly weekMade: number;
  readonly finishedKits: number;
  readonly wipKits: number;
  readonly resinGrams: number;
  readonly scrapKits: number;
  readonly crewHeadcount: number;
  readonly crewAtMold: number;
  readonly crewAtPack: number;
  readonly machineWear: number;
  readonly deliveryFillRate: number;
  readonly overtimeAllowed: boolean;
  readonly maintenanceDeferred: boolean;
  readonly systemsBlocked: boolean;
  readonly pace: number;
  readonly aheadKits: number;
  readonly paceRatio: number;
  readonly bankedKits: number;
  readonly weekResults: readonly WeekResult[];
  readonly packagingArrived: boolean;
  readonly packagingResponse: SimState["packaging"]["response"];
  readonly packPressure: number;
  readonly secondKitArrived: boolean;
  readonly secondKitResponse: SimState["secondKit"]["response"];
  readonly moldingKitId: string;
  readonly batchKits: number;
  readonly captainFinished: number;
  readonly qualityReturnsArrived: boolean;
  readonly qualityReturnsResponse: SimState["qualityReturns"]["response"];
  readonly returnsQueue: number;
  readonly reworkLoop: number;
  readonly moldScrapKits: number;
}

export interface DebugView {
  readonly floor: FloorView;
  readonly cashCents: Cents;
  readonly receivablesCents: Cents;
  readonly payablesCents: Cents;
  readonly accruedPayrollCents: Cents;
  readonly starvationLevel: SimState["starvation"]["level"];
  readonly monthClose: SimState["monthClose"];
  readonly log: SimState["log"];
}

export function projectFloor(state: SimState, playback?: DayPlaybackSlice): FloorView {
  const base = projectFloorCore(state);
  if (!playback) {
    return base;
  }
  const cum =
    playback.tickProgress !== undefined
      ? cumulativeAtPlaybackPosition(
          playback.timeline,
          playback.throughTickIndex,
          playback.tickProgress,
          playback.startResinGrams,
        )
      : cumulativeThroughTick(playback.timeline, playback.throughTickIndex);
  return {
    ...base,
    weekMade: base.weekMade + cum.packed,
    finishedKits: base.finishedKits + cum.packed,
    wipKits: Math.max(0, base.wipKits + cum.moldedGood - cum.packed),
    resinGrams: cum.resinGramsLeft,
    scrapKits: base.scrapKits + cum.scrap,
    crewAtMold: playback.timeline.crewAtMold,
    crewAtPack: playback.timeline.crewAtPack,
  };
}

export interface DayPlaybackSlice {
  readonly timeline: DayTimeline;
  readonly throughTickIndex: number;
  readonly tickProgress?: number;
  readonly startResinGrams: number;
  readonly hourStatus?: DayTimeline["hours"][number]["status"];
}

function projectFloorCore(state: SimState): FloorView {
  const pace = paceSnapshot(state);
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const scheduleKits = state.schedule[state.clock.weekIndex] ?? 0;
  return {
    weekIndex: state.clock.weekIndex,
    dayIndex: state.clock.dayIndex,
    dayLabel: days[state.clock.dayIndex] ?? "",
    scheduleKits,
    monthSchedule: state.schedule,
    backlogIn: Math.max(0, state.weekDue - scheduleKits),
    backlogOut: state.backlog,
    dueKits: state.weekDue,
    shippedKits: state.weekShipped,
    weekMade: state.weekMade,
    finishedKits: state.inventory.finishedKits,
    wipKits: state.inventory.wipKits,
    resinGrams: state.inventory.resinGrams,
    scrapKits: state.actuals.scrapKits,
    crewHeadcount: state.crew.headcount,
    crewAtMold: state.crew.atMold,
    crewAtPack: state.crew.atPack,
    machineWear: state.machine.wear,
    deliveryFillRate: state.starvation.deliveryFillRate,
    overtimeAllowed: state.starvation.overtimeAllowed,
    maintenanceDeferred: state.playerMaintenanceDefer || state.starvation.maintenanceDeferred,
    systemsBlocked: state.starvation.systemsBlocked,
    pace: state.weekPlan.pace,
    aheadKits: pace.aheadKits,
    paceRatio: pace.paceRatio,
    bankedKits: state.inventory.finishedKits,
    weekResults: state.weekResults,
    packagingArrived: state.packaging.arrived,
    packagingResponse: state.packaging.response,
    packPressure: packPressureRatio(state, state.inventory.wipKits),
    secondKitArrived: state.secondKit.arrived,
    secondKitResponse: state.secondKit.response,
    moldingKitId: state.productionRun.kitId,
    batchKits: state.weekPlan.batchKits,
    captainFinished: state.inventory.kits.captain?.finished ?? 0,
    qualityReturnsArrived: state.qualityReturns.arrived,
    qualityReturnsResponse: state.qualityReturns.response,
    ...routingSnapshot(state.inventory.kits),
    moldScrapKits: Math.max(0, state.actuals.scrapKits - state.actuals.qcScrapKits),
  };
}

export type { DayPlaybackSlice as FloorPlaybackSlice };

export function projectDebug(state: SimState): DebugView {
  return {
    floor: projectFloor(state),
    cashCents: state.cashCents,
    receivablesCents: remaining(state.receivables),
    payablesCents: remaining(state.payables),
    accruedPayrollCents: unitsToCents(state.accruedPayrollUnits),
    starvationLevel: state.starvation.level,
    monthClose: state.monthClose,
    log: state.log,
  };
}

function remaining(invoices: SimState["receivables"]): Cents {
  return invoices.reduce((sum, invoice) => sum + invoice.remainingCents, 0) as Cents;
}