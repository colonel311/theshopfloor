import type { FloorView } from "../sim/views";

export interface ScheduleStrip {
  readonly root: HTMLElement;
  update(view: FloorView): void;
}

export function mountScheduleStrip(): ScheduleStrip {
  const root = document.createElement("div");
  root.className = "schedule";

  const weeks = document.createElement("div");
  weeks.className = "schedule-weeks";

  const pace = document.createElement("div");
  pace.className = "schedule-pace";

  const due = document.createElement("span");
  due.className = "schedule-due";

  const marker = document.createElement("span");
  marker.className = "schedule-marker";

  pace.append(due, marker);
  root.append(weeks, pace);

  function update(view: FloorView): void {
    weeks.replaceChildren();
    const schedule = view.monthSchedule;
    for (let i = 0; i < 4; i += 1) {
      const stack = document.createElement("div");
      stack.className = "week-stack";
      const kits = schedule[i] ?? 0;
      const h = Math.min(48, 8 + Math.round(kits / 25));
      const bar = document.createElement("div");
      bar.className = "week-bar";
      if (i === view.weekIndex) {
        bar.classList.add("current");
      } else if (i > view.weekIndex) {
        bar.classList.add("future");
      }
      bar.style.height = `${h}px`;
      if (view.backlog > 0 && i === view.weekIndex) {
        const red = document.createElement("div");
        red.className = "backlog-segment";
        red.style.height = `${Math.min(h, 6 + Math.round(view.backlog / 40))}px`;
        bar.append(red);
      }
      const label = document.createElement("span");
      label.className = "week-label";
      label.textContent = String(kits);
      stack.append(bar, label);
      weeks.append(stack);
    }

    const ahead = view.aheadKits;
    due.textContent = `${view.weekMade} of ${view.dueKits} this week`;
    marker.textContent = ahead >= 0 ? `+${ahead}` : String(ahead);
    marker.className = ahead >= 0 ? "schedule-marker ahead" : "schedule-marker behind";
  }

  return { root, update };
}