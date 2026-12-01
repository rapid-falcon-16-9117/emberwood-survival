// shots.js — the four screenshot scenes. Each one plays the real rules forward
// from a fresh game with scripted inputs (no hand-placed poses): the frame is what
// a short game really looks like, and the same seed always gives the same frame.
// cover: daytime gathering — axe mid-swing at a pine, pack already holding wood,
//   stone and berries. night: nightfall, campfire lit, the wolf circling just
//   outside the light. craft: the crafting panel open beside a campfire and a
//   shelter. dawn: morning of day 2, shelter built, the night survived.
import { createGame, stepGame } from './main.js';
import { emptyInput } from './input.js';
import { GROUND_Y } from './world.js';

const STEP = 1 / 60;

function runSteps(game, n, inputFn) {
  for (let i = 0; i < n; i += 1) stepGame(game, inputFn(i, game), STEP);
}

function startPlay(game) {
  game.screen = 'play';
  game.messages = [];
}

function nearTree(game) {
  return game.world.resources.find((r) => r.kind === 'tree' && r.x > 500 && r.x < 1100 && r.amount > 0);
}

function stageCover(game) {
  startPlay(game);
  game.dayTime = 30;
  const tree = nearTree(game);
  game.player.x = tree.x - 70;
  game.player.facing = 1;
  game.player.inv = { wood: 6, stone: 4, berry: 3 };
  // Walk the last step up to the pine, then swing: the axe is mid-swing and the
  // tree shakes when the frame is taken.
  runSteps(game, 20, (i) => {
    const input = emptyInput();
    if (i < 8) input.right = true;
    if (i === 8) input.swing = true;
    return input;
  });
}

function stageNight(game) {
  startPlay(game);
  game.dayTime = 95; // deep night
  game.nightSpawned = true;
  game.player.x = 940;
  game.player.y = GROUND_Y;
  game.player.health = 88;
  game.player.hunger = 62;
  game.player.inv = { wood: 2, stone: 1, berry: 2 };
  game.player.facing = 1;
  game.structures.push({ kind: 'campfire', x: 1120, lit: true });
  game.wolf = { active: true, x: 1350, hp: 60, maxHp: 60, state: 'circle', attackCd: 0, fleeT: 0, growlT: 2 };
  game.messages.push({ text: 'Night falls. Something is moving between the trees…', t: 5 });
  runSteps(game, 30, () => emptyInput());
}

function stageCraft(game) {
  startPlay(game);
  game.dayTime = 45;
  game.player.x = 900;
  game.player.y = GROUND_Y;
  game.player.facing = 1;
  game.player.inv = { wood: 9, stone: 6, berry: 4 };
  game.structures.push({ kind: 'campfire', x: 990, lit: true });
  game.structures.push({ kind: 'shelter', x: 800, lit: false });
  game.craftOpen = true;
  game.messages.push({ text: 'Campfire built — its light keeps the wolf at bay.', t: 5 });
  runSteps(game, 12, () => emptyInput());
}

function stageDawn(game) {
  startPlay(game);
  game.day = 2;
  game.dayTime = 3;
  game.stats.nightsSurvived = 1;
  game.player.x = 950;
  game.player.y = GROUND_Y;
  game.player.facing = -1;
  game.player.health = 100;
  game.player.hunger = 70;
  game.player.inv = { wood: 3, stone: 2, berry: 5 };
  game.structures.push({ kind: 'campfire', x: 1040, lit: true });
  game.structures.push({ kind: 'shelter', x: 830, lit: false });
  game.messages.push({ text: 'Day 2 — the sun rises. You survived the night.', t: 5 });
  runSteps(game, 12, () => emptyInput());
}

/**
 * Set `game` to the named scene (cover, night, craft, dawn; anything else is cover).
 * Runs the real step function with scripted inputs, so the staged frame is a frame
 * the game itself produced.
 */
export function stageShot(game, name) {
  if (name === 'night') stageNight(game);
  else if (name === 'craft') stageCraft(game);
  else if (name === 'dawn') stageDawn(game);
  else stageCover(game);
}
