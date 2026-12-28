import type { SimState } from "../sim/types";

export interface MonthCompletePanel {
  readonly root: HTMLElement;
  show(state: SimState): void;
  hide(): void;
}

export function mountMonthCompletePanel(): MonthCompletePanel {
  const root = document.createElement("section");
  root.className = "panel month-panel";
  root.hidden = true;

  const title = document.createElement("p");
  title.textContent = "Month complete";

  const list = document.createElement("dl");
  list.className = "review-facts";

  root.append(title, list);

  return {
    root,
    show(state) {
      root.hidden = false;
      list.replaceChildren();
      const shipped = state.weekResults.reduce((s, w) => s + w.shippedKits, 0);
      const scrap = state.weekResults.reduce((s, w) => s + w.scrapKits, 0);
      add(list, "Weeks", String(state.weekResults.length));
      add(list, "Shipped", String(shipped));
      add(list, "Backlog", String(state.backlog));
      add(list, "Scrap", String(scrap));
    },
    hide() {
      root.hidden = true;
    },
  };
}

function add(list: HTMLDListElement, term: string, value: string): void {
  const dt = document.createElement("dt");
  dt.textContent = term;
  const dd = document.createElement("dd");
  dd.textContent = value;
  list.append(dt, dd);
}