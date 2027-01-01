import {
  distributorSecondKitEvent,
  qualityReturnsCrisisEvent,
  retailerPackagingEvent,
  type PackagingResponseId,
  type QualityReturnsResponseId,
  type SecondKitResponseId,
} from "../data/events";
import { setPackagingResponse } from "../sim/events";
import { applyWeekPlan } from "../sim/player";
import { captainLineActive, setSecondKitResponse } from "../sim/secondKit";
import { setQualityReturnsResponse } from "../sim/qualityReturns";
import { WeekPlanLockedError } from "../sim/weekPlan";
import type { SimState } from "../sim/types";
import {
  answeredWeekEvents,
  EVENT_SUMMARY_COMMITTED_LABEL,
  eventResponsesLockedForUi,
  pendingWeekEvents,
  weekEventPending,
  type WeekEventKind,
} from "./weekPlanEventModel";
import { MOTION_MS, prefersReducedMotion } from "./motion";

type Phase = "week-plan" | "playback" | "week-review" | "month-complete";

export interface WeekPlanEvents {
  readonly modalLayer: HTMLElement;
  sync(state: SimState, phase: Phase): void;
  onChange(handler: (next: SimState) => void): void;
}

const EVENT_COPY: Record<
  WeekEventKind,
  { title: string; body: string; hint: string; responses: readonly { id: string; label: string }[] }
> = {
  packaging: {
    title: retailerPackagingEvent.title,
    body: retailerPackagingEvent.description,
    hint: retailerPackagingEvent.plainHint,
    responses: retailerPackagingEvent.responses,
  },
  secondKit: {
    title: distributorSecondKitEvent.title,
    body: distributorSecondKitEvent.description,
    hint: distributorSecondKitEvent.plainHint,
    responses: distributorSecondKitEvent.responses,
  },
  qualityReturns: {
    title: qualityReturnsCrisisEvent.title,
    body: qualityReturnsCrisisEvent.description,
    hint: qualityReturnsCrisisEvent.plainHint,
    responses: qualityReturnsCrisisEvent.responses,
  },
};

function responseLabel(kind: WeekEventKind, responseId: string): string {
  const def = EVENT_COPY[kind].responses.find((item) => item.id === responseId);
  return def?.label ?? responseId;
}

function hintSeen(state: SimState, kind: WeekEventKind): boolean {
  switch (kind) {
    case "packaging":
      return state.packaging.hintSeen;
    case "secondKit":
      return state.secondKit.hintSeen;
    case "qualityReturns":
      return state.qualityReturns.hintSeen;
  }
}

function selectedResponseId(state: SimState, kind: WeekEventKind): string | null {
  switch (kind) {
    case "packaging":
      return state.packaging.response;
    case "secondKit":
      return state.secondKit.response;
    case "qualityReturns":
      return state.qualityReturns.response;
  }
}

function applyResponse(state: SimState, kind: WeekEventKind, responseId: string): SimState {
  switch (kind) {
    case "packaging":
      return setPackagingResponse(state, responseId as PackagingResponseId);
    case "secondKit":
      return setSecondKitResponse(state, responseId as SecondKitResponseId);
    case "qualityReturns":
      return setQualityReturnsResponse(state, responseId as QualityReturnsResponseId);
  }
}

export function mountWeekPlanEvents(summaryHost: HTMLElement): WeekPlanEvents {
  const modalLayer = document.createElement("div");
  modalLayer.className = "event-modal-layer";
  modalLayer.hidden = true;

  const backdrop = document.createElement("div");
  backdrop.className = "event-modal-backdrop";
  backdrop.setAttribute("aria-hidden", "true");

  const dialog = document.createElement("div");
  dialog.className = "event-modal";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");

  const title = document.createElement("p");
  title.className = "event-modal-title";
  title.id = "event-modal-title";
  dialog.setAttribute("aria-labelledby", "event-modal-title");

  const body = document.createElement("p");
  body.className = "event-modal-body";

  const hintToggle = document.createElement("button");
  hintToggle.type = "button";
  hintToggle.className = "hint-link";
  hintToggle.textContent = "Show tradeoffs";

  const hint = document.createElement("p");
  hint.className = "event-hint";
  hint.hidden = true;

  const choices = document.createElement("div");
  choices.className = "event-choices";

  const batchRow = document.createElement("div");
  batchRow.className = "batch-row";
  batchRow.hidden = true;

  const batchLabel = document.createElement("span");
  batchLabel.className = "batch-label";

  const batchDown = document.createElement("button");
  batchDown.type = "button";
  batchDown.className = "btn-secondary";
  batchDown.textContent = "Smaller batch";

  const batchUp = document.createElement("button");
  batchUp.type = "button";
  batchUp.className = "btn-secondary";
  batchUp.textContent = "Larger batch";

  batchRow.append(batchLabel, batchDown, batchUp);

  const reopenBar = document.createElement("div");
  reopenBar.className = "event-modal-reopen";

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "btn-secondary event-modal-close";
  closeBtn.textContent = "Close";

  reopenBar.append(closeBtn);

  dialog.append(title, body, hintToggle, hint, choices, batchRow, reopenBar);
  modalLayer.append(backdrop, dialog);

  let current: SimState | null = null;
  let phase: Phase = "week-plan";
  let onChange: ((s: SimState) => void) | null = null;
  let openKind: WeekEventKind | null = null;
  let forced = false;
  let hintOpen = false;
  let lastFocused: HTMLElement | null = null;
  const summaryKindsSeen = new Set<WeekEventKind>();
  let exiting = false;
  let modalExitPending = false;

  function afterModalExit(done: () => void): void {
    if (prefersReducedMotion() || modalLayer.hidden) {
      done();
      return;
    }
    exiting = true;
    modalLayer.classList.add("is-exiting");
    window.setTimeout(() => {
      modalLayer.classList.remove("is-exiting");
      exiting = false;
      done();
    }, MOTION_MS.exit);
  }

  hintToggle.addEventListener("click", () => {
    hintOpen = !hintOpen;
    hint.hidden = !hintOpen;
    hintToggle.textContent = hintOpen ? "Hide tradeoffs" : "Show tradeoffs";
  });

  function closeModal(immediate = false): void {
    const finish = () => {
      modalLayer.hidden = true;
      openKind = null;
      forced = false;
      hintOpen = false;
      modalLayer.classList.remove("is-exiting");
      exiting = false;
      if (lastFocused) {
        lastFocused.focus();
        lastFocused = null;
      }
    };
    if (immediate || modalLayer.hidden || prefersReducedMotion()) {
      finish();
      return;
    }
    afterModalExit(finish);
  }

  function openModal(kind: WeekEventKind, isForced: boolean): void {
    if (!isForced && current && eventResponsesLockedForUi(current)) {
      return;
    }
    openKind = kind;
    forced = isForced;
    hintOpen = false;
    lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    renderModal();
    modalLayer.hidden = false;
    const first = dialog.querySelector<HTMLElement>("button:not([disabled])");
    first?.focus();
  }

  function syncBatchRow(state: SimState): void {
    const show = openKind === "secondKit" && captainLineActive(state);
    batchRow.hidden = !show;
    if (!show) {
      return;
    }
    batchLabel.textContent = `Batch ${state.weekPlan.batchKits} kits`;
  }

  function rebuildChoices(state: SimState, kind: WeekEventKind): void {
    choices.replaceChildren();
    const copy = EVENT_COPY[kind];
    const selected = selectedResponseId(state, kind);
    for (const response of copy.responses) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-secondary event-choice";
      btn.textContent = response.label;
      if (selected === response.id) {
        btn.classList.add("selected");
      }
      btn.addEventListener("click", () => {
        if (!current || exiting) {
          return;
        }
        const next = applyResponse(current, kind, response.id);
        current = next;
        const animateClose = !prefersReducedMotion() && !modalLayer.hidden;
        if (animateClose) {
          modalExitPending = true;
        }
        onChange?.(current);
        if (animateClose) {
          afterModalExit(() => {
            modalExitPending = false;
            syncModalLayer();
          });
        }
      });
      choices.append(btn);
    }
  }

  function renderModal(): void {
    if (!current || !openKind) {
      return;
    }
    const kind = openKind;
    const copy = EVENT_COPY[kind];
    title.textContent = copy.title;
    body.textContent = copy.body;
    hint.textContent = copy.hint;

    const firstTime = !hintSeen(current, kind) && selectedResponseId(current, kind) === null;
    hintToggle.hidden = !firstTime;
    if (!firstTime) {
      hint.hidden = true;
      hintToggle.textContent = "Show tradeoffs";
    } else {
      hint.hidden = !hintOpen;
      hintToggle.textContent = hintOpen ? "Hide tradeoffs" : "Show tradeoffs";
    }

    rebuildChoices(current, kind);
    syncBatchRow(current);

    reopenBar.hidden = forced;
  }

  closeBtn.addEventListener("click", () => closeModal());

  dialog.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !forced) {
      ev.preventDefault();
      closeModal();
    }
    if (ev.key !== "Tab") {
      return;
    }
    const focusable = [
      ...dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (focusable.length === 0) {
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (ev.shiftKey && document.activeElement === first) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && document.activeElement === last) {
      ev.preventDefault();
      first.focus();
    }
  });

  batchDown.addEventListener("click", () => {
    if (!current || openKind !== "secondKit" || !captainLineActive(current)) {
      return;
    }
    const step = 10;
    const nextBatch = Math.max(5, current.weekPlan.batchKits - step);
    try {
      let next = applyWeekPlan(current, { batchKits: nextBatch });
      next = {
        ...next,
        productionRun: {
          ...next.productionRun,
          batchRemaining: Math.min(next.productionRun.batchRemaining, nextBatch),
        },
      };
      current = next;
    } catch (err) {
      if (err instanceof WeekPlanLockedError) {
        return;
      }
      throw err;
    }
    syncBatchRow(current);
    onChange?.(current);
  });

  batchUp.addEventListener("click", () => {
    if (!current || openKind !== "secondKit" || !captainLineActive(current)) {
      return;
    }
    const step = 10;
    const nextBatch = Math.min(120, current.weekPlan.batchKits + step);
    try {
      current = applyWeekPlan(current, { batchKits: nextBatch });
    } catch (err) {
      if (err instanceof WeekPlanLockedError) {
        return;
      }
      throw err;
    }
    syncBatchRow(current);
    onChange?.(current);
  });

  function rebuildSummaries(state: SimState): void {
    summaryHost.replaceChildren();
    const locked = eventResponsesLockedForUi(state);
    for (const kind of answeredWeekEvents(state)) {
      const pickId = selectedResponseId(state, kind);
      if (!pickId) {
        continue;
      }
      const row = document.createElement("div");
      row.className = "event-summary-row";
      if (!summaryKindsSeen.has(kind)) {
        row.classList.add("is-entering");
        summaryKindsSeen.add(kind);
      }
      if (locked) {
        row.classList.add("event-summary-row-locked");
      }

      const rowTitle = document.createElement("span");
      rowTitle.className = "event-summary-title";
      rowTitle.textContent = EVENT_COPY[kind].title;

      const pick = document.createElement("span");
      pick.className = "event-summary-pick";
      pick.textContent = responseLabel(kind, pickId);

      if (locked) {
        const text = document.createElement("div");
        text.className = "event-summary-text";
        text.append(rowTitle, pick);
        const lockLabel = document.createElement("span");
        lockLabel.className = "event-summary-locked";
        lockLabel.textContent = EVENT_SUMMARY_COMMITTED_LABEL;
        lockLabel.setAttribute("aria-label", EVENT_SUMMARY_COMMITTED_LABEL);
        row.append(text, lockLabel);
      } else {
        const textBtn = document.createElement("button");
        textBtn.type = "button";
        textBtn.className = "event-summary-text";
        textBtn.append(rowTitle, pick);

        const change = document.createElement("button");
        change.type = "button";
        change.className = "btn-secondary event-summary-change";
        change.textContent = "Change";

        const open = () => openModal(kind, false);
        textBtn.addEventListener("click", open);
        change.addEventListener("click", open);

        row.append(textBtn, change);
      }

      summaryHost.append(row);
    }
  }

  function syncModalLayer(): void {
    if (!current) {
      return;
    }
    const state = current;
    if (phase === "week-review" || phase === "month-complete" || phase === "playback") {
      return;
    }
    if (eventResponsesLockedForUi(state) && openKind && !forced) {
      closeModal(true);
    }

    const pending = pendingWeekEvents(state);
    if (openKind) {
      if (forced) {
        if (weekEventPending(state, openKind)) {
          renderModal();
          modalLayer.hidden = false;
        } else {
          const still = pendingWeekEvents(state);
          if (still.length > 0) {
            openModal(still[0], true);
          } else {
            closeModal(modalExitPending || exiting);
          }
        }
      } else {
        renderModal();
        modalLayer.hidden = false;
      }
      return;
    }

    if (pending.length > 0) {
      openModal(pending[0], true);
    }
  }

  return {
    modalLayer,
    sync(state, nextPhase) {
      current = state;
      phase = nextPhase;
      if (phase === "week-review" || phase === "month-complete") {
        closeModal(true);
        summaryHost.replaceChildren();
        summaryKindsSeen.clear();
        return;
      }

      if (phase === "playback") {
        closeModal(true);
        rebuildSummaries(state);
        return;
      }

      rebuildSummaries(state);
      if (modalExitPending) {
        return;
      }
      syncModalLayer();
    },
    onChange(handler) {
      onChange = handler;
    },
  };
}