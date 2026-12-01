// main.js — Emberwood: the game loop, survival rules, and the browser bootstrap.
// One fixed 1/60 s step: read input, move the forager, gather and craft, run the
// day/night clock and the wolf, drain hunger, and decide win/lose. The loop below
// runs it live in the browser; shots.js drives the same step function for screenshots.
import { createWorld, nearestResource, nearCampfire, phaseOf, RECIPES, RESOURCE_DEFS, WORLD_W, GROUND_Y, DAY_LEN, DAY_END, DUSK_END, NIGHTS_TO_WIN } from './world.js';
import { drawGame } from './render.js';
import { initInput, readLiveInput, consumeEdges, emptyInput } from './input.js';
import { initAudio, playSound } from './audio.js';
import { stageShot } from './shots.js';

const STEP = 1 / 60;
const WALK_SPEED = 230;
const JUMP_V = 560;
const GRAVITY = 1500;
const SWING_RANGE = 100;
const SWING_CD = 0.45;

/** A fresh game: day 1, full health and hunger, an empty pack, a new forest. */
export function createGame(seed = 1) {
  return {
    seed,
    screen: 'title', // title | play | won | lost
    day: 1,
    dayTime: 8, // morning: the sun is already up when you arrive
    t: 0,
    player: {
      x: 640, y: GROUND_Y, vy: 0, onGround: true, facing: 1,
      health: 100, hunger: 100, inv: { wood: 0, stone: 0, berry: 0 },
      torch: false, swingT: 0, swingCd: 0, hurtT: 0, walkPhase: 0, moving: false,
    },
    world: createWorld(seed),
    structures: [],
    wolf: { active: false, x: 0, hp: 50, maxHp: 50, state: 'hidden', attackCd: 0, fleeT: 0, growlT: 0 },
    particles: [],
    floats: [],
    messages: [],
    craftOpen: false,
    nightSpawned: false,
    rngState: seed * 2654435761 >>> 0,
    stats: { gathered: 0, crafted: 0, wolvesDrivenOff: 0, nightsSurvived: 0 },
    endReason: '',
  };
}

/** Small deterministic roll from the game's own state (keeps shots reproducible). */
function gameRand(game) {
  game.rngState = (game.rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(game.rngState ^ (game.rngState >>> 15), 1 | game.rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function say(game, text) {
  game.messages.push({ text, t: 5 });
  if (game.messages.length > 3) game.messages.shift();
}

function floatText(game, x, y, text, color) {
  game.floats.push({ x, y, text, color, t: 1.4 });
  if (game.floats.length > 12) game.floats.shift();
}

function burst(game, x, y, color, n, speed) {
  for (let i = 0; i < n; i += 1) {
    game.particles.push({ x, y, vx: (gameRand(game) - 0.5) * speed, vy: -gameRand(game) * speed * 0.7, t: 0.5 + gameRand(game) * 0.4, max: 0.9, color, size: 2 + gameRand(game) * 3, kind: 'chip' });
  }
  if (game.particles.length > 220) game.particles.splice(0, game.particles.length - 220);
}

/** Can the pack afford this recipe? */
export function canAfford(game, key) {
  const r = RECIPES[key];
  const inv = game.player.inv;
  return inv.wood >= r.wood && inv.stone >= r.stone && inv.berry >= r.berry;
}

function payFor(game, key) {
  const r = RECIPES[key];
  game.player.inv.wood -= r.wood;
  game.player.inv.stone -= r.stone;
  game.player.inv.berry -= r.berry;
}

/** Build a campfire / shelter / torch at the forager's side. */
function craft(game, key) {
  const p = game.player;
  if (key === 'torch' && p.torch) {
    say(game, 'You already carry a torch.');
    return;
  }
  if (!canAfford(game, key)) {
    const r = RECIPES[key];
    say(game, `Need ${r.wood} wood, ${r.stone} stone${r.berry ? `, ${r.berry} berries` : ''} for a ${r.name.toLowerCase()}.`);
    return;
  }
  payFor(game, key);
  game.stats.crafted += 1;
  if (key === 'torch') {
    p.torch = true;
    say(game, 'Torch lit — its light follows you into the dark.');
  } else {
    const x = Math.max(80, Math.min(WORLD_W - 80, p.x + p.facing * 90));
    game.structures.push({ kind: key, x, lit: key === 'campfire' });
    say(game, key === 'campfire' ? 'Campfire built — its light keeps the wolf at bay.' : 'Shelter built — rest near it at night to recover.');
  }
  playSound('craft');
  burst(game, p.x + p.facing * 50, p.y - 40, '#ffd27a', 10, 120);
}

/** Swing the axe: gather from a nearby resource, or drive the wolf back. */
function swing(game) {
  const p = game.player;
  if (p.swingCd > 0) return;
  p.swingT = 0.28;
  p.swingCd = SWING_CD;
  const reach = p.x + p.facing * 60;
  const res = nearestResource(game.world, reach, SWING_RANGE);
  if (res) {
    res.amount -= 1;
    res.shake = 0.35;
    const def = RESOURCE_DEFS[res.kind];
    p.inv[def.give] += 1;
    game.stats.gathered += 1;
    floatText(game, res.x, GROUND_Y - 120, `+1 ${def.label}`, '#ffe9a8');
    burst(game, res.x, GROUND_Y - 70, res.kind === 'tree' ? '#7a9a4d' : res.kind === 'rock' ? '#9aa3ad' : '#e86a7a', 8, 100);
    playSound(res.kind === 'tree' ? 'chop' : 'pickup');
    if (res.amount <= 0 && res.kind === 'bush') res.regrow = RESOURCE_DEFS.bush.regrow;
    return;
  }
  const w = game.wolf;
  if (w.active && Math.abs(w.x - p.x) < 120) {
    w.hp -= 25;
    w.state = 'flee';
    w.fleeT = 2.5;
    floatText(game, w.x, GROUND_Y - 90, 'The wolf yelps!', '#ffb3b3');
    playSound('hurt');
    if (w.hp <= 0) {
      w.active = false;
      game.stats.wolvesDrivenOff += 1;
      say(game, 'The wolf flees into the dark. It will be back tomorrow night.');
    }
    return;
  }
  playSound('chop');
}

/** Spawn tonight's wolf at the forest's edge, downwind of the forager. */
function spawnWolf(game) {
  const p = game.player;
  const dir = p.x < WORLD_W / 2 ? 1 : -1;
  const x = Math.max(60, Math.min(WORLD_W - 60, p.x + dir * 720));
  game.wolf = { active: true, x, hp: 50 + game.day * 10, maxHp: 50 + game.day * 10, state: 'prowl', attackCd: 0, fleeT: 0, growlT: 0 };
  game.nightSpawned = true;
  say(game, game.day === 1 ? 'Night falls. Something is moving between the trees…' : `Night ${game.day}. The wolf is hunting again.`);
  playSound('growl');
}

/** One wolf step: prowl, chase, circle a campfire, flee, or attack. */
function stepWolf(game, dt) {
  const w = game.wolf;
  const p = game.player;
  if (!w.active) return;
  w.attackCd = Math.max(0, w.attackCd - dt);
  w.growlT -= dt;
  const fire = nearCampfire(game.structures, w.x, 230);
  const dist = Math.abs(w.x - p.x);
  if (w.state === 'flee') {
    w.fleeT -= dt;
    w.x += (w.x < p.x ? -1 : 1) * 230 * dt;
    if (w.fleeT <= 0) w.state = 'prowl';
    return;
  }
  if (fire && dist < 320) {
    // The fire holds it off: it circles just outside the light, growling.
    w.state = 'circle';
    const edge = fire.x + (w.x < fire.x ? -230 : 230);
    w.x += Math.sign(edge - w.x) * 55 * dt;
    if (w.growlT <= 0) {
      w.growlT = 3;
      playSound('growl');
    }
    return;
  }
  if (dist < 320) w.state = 'chase';
  else if (w.state === 'chase' && dist > 420) w.state = 'prowl';
  const speed = w.state === 'chase' ? 165 : 62;
  w.x += Math.sign(p.x - w.x) * speed * dt;
  w.x = Math.max(40, Math.min(WORLD_W - 40, w.x));
  if (dist < 46 && w.attackCd <= 0) {
    w.attackCd = 1.2;
    p.health -= 12;
    p.hurtT = 0.6;
    p.x += (p.x < w.x ? -1 : 1) * 36;
    floatText(game, p.x, GROUND_Y - 110, '-12', '#ff7a6a');
    playSound('hurt');
    if (p.health <= 0) {
      p.health = 0;
      game.screen = 'lost';
      game.endReason = 'The wolf got you on night ' + game.day + '.';
      playSound('lose');
    }
  }
}

/** Advance the clock; dawn ends the night and may end the game in victory. */
function stepClock(game, dt) {
  game.dayTime += dt;
  if (game.dayTime >= DAY_LEN) {
    game.dayTime -= DAY_LEN;
    game.day += 1;
    game.nightSpawned = false;
    game.wolf.active = false;
    if (game.day > NIGHTS_TO_WIN) {
      game.screen = 'won';
      game.stats.nightsSurvived = NIGHTS_TO_WIN;
      playSound('win');
      return;
    }
    game.stats.nightsSurvived = game.day - 1;
    game.world.rain = gameRand(game) < 0.3;
    say(game, `Day ${game.day} — the sun rises. You survived the night.`);
  }
  const phase = phaseOf(game.dayTime);
  if (phase.name === 'night' && !game.nightSpawned && game.day <= NIGHTS_TO_WIN) spawnWolf(game);
}

/** One fixed step of the live game. `input` is readLiveInput() or a scripted shot input. */
export function stepGame(game, input, dt) {
  game.t += dt;
  for (const m of game.messages) m.t -= dt;
  game.messages = game.messages.filter((m) => m.t > 0);
  for (const f of game.floats) f.t -= dt;
  game.floats = game.floats.filter((f) => f.t > 0);
  for (const pt of game.particles) {
    pt.t -= dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
  }
  game.particles = game.particles.filter((pt) => pt.t > 0);
  for (const r of game.world.resources) {
    r.shake = Math.max(0, r.shake - dt);
    if (r.amount <= 0 && r.kind === 'bush') {
      r.regrow -= dt;
      if (r.regrow <= 0) r.amount = r.max;
    }
  }

  if (game.screen === 'title') {
    if (input.start) {
      game.screen = 'play';
      say(game, 'Gather wood, stone and berries — build a campfire before dark.');
    }
    return;
  }
  if (game.screen === 'won' || game.screen === 'lost') {
    if (input.restart) {
      const fresh = createGame(game.seed);
      fresh.screen = 'play';
      Object.keys(game).forEach((k) => delete game[k]);
      Object.assign(game, fresh);
    }
    return;
  }

  const p = game.player;
  p.swingT = Math.max(0, p.swingT - dt);
  p.swingCd = Math.max(0, p.swingCd - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);

  // Movement + jumping.
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  p.moving = dir !== 0;
  if (dir !== 0) {
    p.facing = dir;
    p.x += dir * WALK_SPEED * dt;
    p.walkPhase += dt * 11;
  }
  p.x = Math.max(40, Math.min(WORLD_W - 40, p.x));
  if (input.jump && p.onGround) {
    p.vy = -JUMP_V;
    p.onGround = false;
  }
  p.vy += GRAVITY * dt;
  p.y += p.vy * dt;
  if (p.y >= GROUND_Y) {
    p.y = GROUND_Y;
    p.vy = 0;
    p.onGround = true;
  }

  // Actions.
  if (input.swing) swing(game);
  if (input.eat) {
    if (p.inv.berry > 0 && p.hunger < 100) {
      p.inv.berry -= 1;
      p.hunger = Math.min(100, p.hunger + 25);
      p.health = Math.min(100, p.health + 4);
      floatText(game, p.x, GROUND_Y - 110, '+25 hunger', '#ffb3c2');
      playSound('eat');
    } else if (p.inv.berry <= 0) say(game, 'No berries — gather some from the bushes.');
  }
  if (input.craftFire) craft(game, 'campfire');
  if (input.craftShelter) craft(game, 'shelter');
  if (input.craftTorch) craft(game, 'torch');
  if (input.craftMenu) game.craftOpen = !game.craftOpen;

  // Hunger drains; an empty belly eats your health. Shelter + fire mend you.
  const phase = phaseOf(game.dayTime);
  p.hunger = Math.max(0, p.hunger - (phase.name === 'night' ? 0.42 : 0.26) * dt);
  if (p.hunger <= 0) {
    p.health -= 3 * dt;
    if (game.t % 1 < dt) say(game, 'You are starving — eat berries (Q).');
  }
  const shelter = game.structures.find((s) => s.kind === 'shelter' && Math.abs(s.x - p.x) < 160);
  if (shelter && phase.name === 'night' && p.health < 100) p.health = Math.min(100, p.health + 2 * dt);
  const fire = nearCampfire(game.structures, p.x, 200);
  if (fire && phase.name === 'night' && p.health < 100) p.health = Math.min(100, p.health + 0.8 * dt);
  if (p.health <= 0) {
    p.health = 0;
    game.screen = 'lost';
    game.endReason = p.hunger <= 0 ? 'Hunger took you in the Emberwood.' : 'You did not survive the forest.';
    playSound('lose');
    return;
  }

  // Ambient life: drifting leaves by day, fireflies by night, rain when it comes.
  if (gameRand(game) < (phase.name === 'night' ? 0.12 : 0.05)) {
    const isFirefly = phase.name === 'night';
    game.particles.push({
      x: p.x + (gameRand(game) - 0.5) * 1100, y: isFirefly ? GROUND_Y - 60 - gameRand(game) * 260 : 40 + gameRand(game) * 120,
      vx: isFirefly ? (gameRand(game) - 0.5) * 24 : -14 - gameRand(game) * 20, vy: isFirefly ? (gameRand(game) - 0.5) * 16 : 22 + gameRand(game) * 18,
      t: 2.5, max: 2.5, color: isFirefly ? '#d8f79a' : '#c9a86a', size: isFirefly ? 2.5 : 3.5, kind: isFirefly ? 'firefly' : 'leaf',
    });
  }
  if (game.world.rain && gameRand(game) < 0.5) {
    game.particles.push({ x: p.x + (gameRand(game) - 0.5) * 1300, y: -10, vx: -40, vy: 640, t: 1.1, max: 1.1, color: '#9db8d6', size: 2, kind: 'rain' });
  }
  // Campfire embers.
  for (const s of game.structures) {
    if (s.kind === 'campfire' && gameRand(game) < 0.3) {
      game.particles.push({ x: s.x + (gameRand(game) - 0.5) * 26, y: GROUND_Y - 26, vx: (gameRand(game) - 0.5) * 14, vy: -50 - gameRand(game) * 50, t: 0.9, max: 0.9, color: gameRand(game) < 0.5 ? '#ffb347' : '#ff7a3c', size: 2.5, kind: 'ember' });
    }
  }

  stepWolf(game, dt);
  stepClock(game, dt);
}

// ---- browser bootstrap ----
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || '') || Math.floor(Math.random() * 100000) + 1;
let game = createGame(seed);
initInput(() => initAudio());

const shotName = params.get('shot');
if (shotName) {
  stageShot(game, shotName);
  drawGame(ctx, game);
  window.__SHOT_READY__ = true;
  window.__GAME_DEBUG__ = () => ({
    screen: game.screen, day: game.day, dayTime: Math.round(game.dayTime),
    health: Math.round(game.player.health), hunger: Math.round(game.player.hunger),
    inv: game.player.inv, structures: game.structures.map((s) => s.kind),
    wolf: game.wolf.active ? game.wolf.state : 'absent',
  });
} else {
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    while (acc >= STEP) {
      const input = readLiveInput();
      stepGame(game, input, STEP);
      consumeEdges();
      acc -= STEP;
    }
    drawGame(ctx, game);
    const status = document.getElementById('status');
    if (status) status.textContent = `Day ${game.day}, health ${Math.round(game.player.health)}, hunger ${Math.round(game.player.hunger)}.`;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__GAME_DEBUG__ = () => ({
    screen: game.screen, day: game.day, dayTime: Math.round(game.dayTime),
    health: Math.round(game.player.health), hunger: Math.round(game.player.hunger),
    inv: game.player.inv, structures: game.structures.map((s) => s.kind),
    wolf: game.wolf.active ? game.wolf.state : 'absent',
  });
}

// Keep the module's imports honest for the dossier outline: the shot runner and the
// blank-input helper are part of the game's own source.
export { emptyInput };
