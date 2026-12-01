// world.js — Emberwood's pine-forest world: seeded generation, resources, and the
// day/night clock. One deterministic generator (mulberry32) so the same seed always
// grows the same forest, which is what makes the screenshot scenes reproducible.
export const WORLD_W = 2400;
export const GROUND_Y = 600;
export const CANVAS_W = 1280;
export const CANVAS_H = 720;
/** One full day: 72 s daylight, 12 s dusk, 36 s night. Survive 3 nights to win. */
export const DAY_LEN = 120;
export const DAY_END = 72;
export const DUSK_END = 84;
export const NIGHTS_TO_WIN = 3;

/** Deterministic PRNG: the same seed grows the same forest every time. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What a resource gives, how much it holds, and how long a bush takes to regrow. */
export const RESOURCE_DEFS = {
  tree: { give: 'wood', label: 'Wood', max: 3, regrow: 0 },
  rock: { give: 'stone', label: 'Stone', max: 3, regrow: 0 },
  bush: { give: 'berry', label: 'Berries', max: 4, regrow: 45 },
};

/** Crafting recipes: what each build costs and what it does for you. */
export const RECIPES = {
  campfire: { name: 'Campfire', wood: 5, stone: 3, berry: 0, blurb: 'Light + warmth. Wolves will not come near it.' },
  shelter: { name: 'Shelter', wood: 8, stone: 4, berry: 0, blurb: 'Sleep safe: slowly restores health at night.' },
  torch: { name: 'Torch', wood: 2, stone: 0, berry: 1, blurb: 'A light that follows you through the dark.' },
};

/** Grow the forest: pines, boulders and berry bushes scattered along the ground. */
export function createWorld(seed) {
  const rng = mulberry32(seed);
  const resources = [];
  const used = [];
  const farFrom = (x, minGap) => used.every((u) => Math.abs(u - x) > minGap);
  // A guaranteed starter cluster near spawn so the first minute always teaches gathering.
  const anchors = [
    { kind: 'tree', x: 520 }, { kind: 'tree', x: 760 }, { kind: 'bush', x: 660 },
    { kind: 'rock', x: 880 }, { kind: 'tree', x: 980 }, { kind: 'bush', x: 1120 },
  ];
  for (const a of anchors) {
    resources.push({ kind: a.kind, x: a.x, amount: RESOURCE_DEFS[a.kind].max, max: RESOURCE_DEFS[a.kind].max, shake: 0, regrow: 0, lean: (rng() - 0.5) * 0.12, size: 0.9 + rng() * 0.3 });
    used.push(a.x);
  }
  let x = 120;
  while (x < WORLD_W - 100) {
    x += 55 + rng() * 90;
    const roll = rng();
    const kind = roll < 0.55 ? 'tree' : roll < 0.8 ? 'rock' : 'bush';
    if (!farFrom(x, 48)) continue;
    resources.push({ kind, x: Math.round(x), amount: RESOURCE_DEFS[kind].max, max: RESOURCE_DEFS[kind].max, shake: 0, regrow: 0, lean: (rng() - 0.5) * 0.14, size: 0.8 + rng() * 0.45 });
    used.push(x);
  }
  // Distant hills + a few drifting clouds, placed by the same seed.
  const hills = [];
  for (let i = 0; i < 7; i += 1) hills.push({ x: rng() * WORLD_W, w: 380 + rng() * 320, h: 90 + rng() * 90 });
  const clouds = [];
  for (let i = 0; i < 6; i += 1) clouds.push({ x: rng() * WORLD_W, y: 60 + rng() * 130, s: 0.7 + rng() * 0.9, v: 4 + rng() * 7 });
  return { seed, resources, hills, clouds, rain: false, rainT: 0 };
}

/** Day phase from the clock: 'day' | 'dusk' | 'night', plus 0..1 darkness. */
export function phaseOf(dayTime) {
  if (dayTime < DAY_END) return { name: 'day', darkness: 0, t: dayTime / DAY_END };
  if (dayTime < DUSK_END) return { name: 'dusk', darkness: (dayTime - DAY_END) / (DUSK_END - DAY_END), t: (dayTime - DAY_END) / (DUSK_END - DAY_END) };
  return { name: 'night', darkness: 1, t: (dayTime - DUSK_END) / (DAY_LEN - DUSK_END) };
}

/** The nearest resource of any kind within `range` px of `x` (or null). */
export function nearestResource(world, x, range) {
  let best = null;
  let bestD = range;
  for (const r of world.resources) {
    if (r.amount <= 0) continue;
    const d = Math.abs(r.x - x);
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return best;
}

/** Is `x` inside the warm light of any lit campfire? */
export function nearCampfire(structures, x, radius = 200) {
  for (const s of structures) {
    if (s.kind === 'campfire' && s.lit && Math.abs(s.x - x) <= radius) return s;
  }
  return null;
}
