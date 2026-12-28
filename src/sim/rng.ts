export interface RngState {
  readonly seed: number;
  readonly state: number;
}

export function createRng(seed: number): RngState {
  const normalized = seed >>> 0;
  return { seed: normalized, state: normalized === 0 ? 0x9e3779b9 : normalized };
}

export function nextUint32(rng: RngState): { rng: RngState; value: number } {
  let t = (rng.state + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = (t ^ (t >>> 14)) >>> 0;
  return { rng: { seed: rng.seed, state: value }, value };
}

export function nextFloat(rng: RngState): { rng: RngState; value: number } {
  const next = nextUint32(rng);
  return { rng: next.rng, value: next.value / 0x1_0000_0000 };
}
