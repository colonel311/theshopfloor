/** Clear legacy inline height clips from older expand animations. */
export function clearHabitListInlineClip(shell: HTMLElement): void {
  shell.style.removeProperty("max-height");
  shell.style.removeProperty("height");
  shell.style.removeProperty("overflow");
}