import type { FloorView } from "../sim/views";

export interface StarvationStrip {
  readonly root: HTMLElement;
  sync(view: FloorView): void;
}

/** Placeholder until Kiln wires floor visuals; surfaces physical starvation only. */
export function mountStarvationStrip(): StarvationStrip {
  const root = document.createElement("div");
  root.className = "starvation-placeholder";
  root.hidden = true;

  return {
    root,
    sync(view) {
      const lines: string[] = [];
      if (view.deliveryFillRate < 1) {
        const pct = Math.round(view.deliveryFillRate * 100);
        lines.push(`Resin deliveries running at ${pct}%`);
      }
      if (!view.overtimeAllowed) {
        lines.push("Overtime not available");
      }
      if (view.maintenanceDeferred) {
        lines.push("Preventive maintenance deferred");
      }
      if (view.systemsBlocked) {
        lines.push("New system investments on hold");
      }
      if (lines.length === 0) {
        root.hidden = true;
        root.replaceChildren();
        return;
      }
      root.hidden = false;
      root.replaceChildren();
      for (const text of lines) {
        const line = document.createElement("p");
        line.textContent = text;
        root.append(line);
      }
    },
  };
}