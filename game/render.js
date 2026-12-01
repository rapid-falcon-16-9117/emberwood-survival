// render.js — every pixel of Emberwood: the day/night sky, the pine forest, the
// forager, the wolf, the campfire light, and the survival HUD. All vector art drawn
// on one canvas; no images are loaded anywhere.
import { WORLD_W, GROUND_Y, CANVAS_W, CANVAS_H, DAY_LEN, DAY_END, DUSK_END, NIGHTS_TO_WIN, phaseOf, RECIPES } from './world.js';

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function mixColor(c1, c2, t) {
  return [0, 1, 2].map((i) => Math.round(lerp(c1[i], c2[i], t)));
}

function rgb(c, a = 1) {
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

const SKY_DAY = [126, 200, 227];
const SKY_DUSK = [232, 130, 84];
const SKY_NIGHT = [13, 18, 46];

/** Camera: follow the forager, clamped to the forest. */
export function cameraX(game) {
  return Math.max(0, Math.min(WORLD_W - CANVAS_W, game.player.x - CANVAS_W / 2));
}

function drawSky(ctx, game, phase) {
  let top;
  let horizon;
  if (phase.name === 'day') {
    top = SKY_DAY;
    horizon = [214, 235, 205];
  } else if (phase.name === 'dusk') {
    top = mixColor(SKY_DAY, SKY_DUSK, phase.t);
    horizon = mixColor([214, 235, 205], [255, 178, 110], phase.t);
  } else {
    top = mixColor(SKY_DUSK, SKY_NIGHT, Math.min(1, phase.t * 3));
    horizon = mixColor([255, 178, 110], [38, 48, 88], Math.min(1, phase.t * 3));
  }
  const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  g.addColorStop(0, rgb(top));
  g.addColorStop(1, rgb(horizon));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CANVAS_W, GROUND_Y + 4);

  // Stars come out at night; the sun arcs by day, the moon by night.
  if (phase.name === 'night' || phase.name === 'dusk') {
    const alpha = phase.name === 'night' ? 0.9 : phase.t * 0.5;
    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    for (let i = 0; i < 70; i += 1) {
      const sx = (i * 173 + 41) % CANVAS_W;
      const sy = (i * 97 + 23) % 260;
      const s = 1 + ((i * 7) % 3) * 0.6;
      ctx.fillRect(sx, sy, s, s);
    }
  }
  const arcT = phase.name === 'day' ? phase.t : phase.name === 'dusk' ? 0.96 : phase.t;
  const cx = 120 + arcT * (CANVAS_W - 240);
  const cy = 430 - Math.sin(arcT * Math.PI) * 320;
  if (phase.name !== 'night') {
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,217,77,0.25)';
    ctx.beginPath();
    ctx.arc(cx, cy, 52, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#e8ecf5';
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgb(SKY_NIGHT);
    ctx.beginPath();
    ctx.arc(cx + 10, cy - 6, 22, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHills(ctx, game, cam) {
  ctx.fillStyle = '#5d7a52';
  for (const h of game.world.hills) {
    const x = h.x - cam * 0.4;
    if (x < -h.w || x > CANVAS_W + h.w) continue;
    ctx.beginPath();
    ctx.ellipse(x, GROUND_Y + 10, h.w / 2, h.h, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }
  // Clouds drift slowly across the sky.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const c of game.world.clouds) {
    const x = ((c.x + game.t * c.v - cam * 0.6) % (WORLD_W + 300) + WORLD_W + 300) % (WORLD_W + 300) - 150;
    if (x < -160 || x > CANVAS_W + 160) continue;
    ctx.beginPath();
    ctx.ellipse(x, c.y, 52 * c.s, 16 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 34 * c.s, c.y + 4, 36 * c.s, 13 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(x - 34 * c.s, c.y + 5, 30 * c.s, 11 * c.s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGround(ctx, game, cam) {
  ctx.fillStyle = '#4a6b3a';
  ctx.fillRect(0, GROUND_Y, CANVAS_W, 14);
  ctx.fillStyle = '#5d4a33';
  ctx.fillRect(0, GROUND_Y + 14, CANVAS_W, CANVAS_H - GROUND_Y - 14);
  ctx.fillStyle = '#6b563d';
  for (let i = 0; i < 40; i += 1) {
    const x = ((i * 211 + 37) % WORLD_W) - cam;
    if (x < -10 || x > CANVAS_W + 10) continue;
    ctx.fillRect(x, GROUND_Y + 22 + ((i * 53) % 80), 14 + ((i * 29) % 22), 5);
  }
  // Grass tufts.
  ctx.strokeStyle = '#3d5c31';
  ctx.lineWidth = 2;
  for (let i = 0; i < 60; i += 1) {
    const x = ((i * 167 + 91) % WORLD_W) - cam;
    if (x < -6 || x > CANVAS_W + 6) continue;
    ctx.beginPath();
    ctx.moveTo(x, GROUND_Y + 2);
    ctx.lineTo(x - 3, GROUND_Y - 8);
    ctx.moveTo(x + 3, GROUND_Y + 2);
    ctx.lineTo(x + 6, GROUND_Y - 7);
    ctx.stroke();
  }
}

function drawTree(ctx, r, cam, t) {
  const x = r.x - cam + (r.shake > 0 ? Math.sin(t * 40) * r.shake * 8 : 0);
  if (x < -90 || x > CANVAS_W + 90) return;
  const s = r.size;
  const lean = r.lean * 40;
  ctx.save();
  ctx.translate(x, GROUND_Y);
  ctx.rotate(r.lean);
  ctx.fillStyle = '#5d4128';
  ctx.fillRect(-7 * s, -52 * s, 14 * s, 52 * s);
  const greens = ['#2e5d33', '#37703c', '#2a5230'];
  for (let i = 0; i < 3; i += 1) {
    const w = (78 - i * 20) * s;
    const y0 = -46 * s - i * 42 * s;
    ctx.fillStyle = greens[i];
    ctx.beginPath();
    ctx.moveTo(-w / 2 + lean * (i + 1) * 0.2, y0);
    ctx.lineTo(lean * (i + 1) * 0.2, y0 - 58 * s);
    ctx.lineTo(w / 2 + lean * (i + 1) * 0.2, y0);
    ctx.closePath();
    ctx.fill();
  }
  if (r.amount <= 0) {
    // A felled pine leaves a stump.
    ctx.fillStyle = '#7a5c38';
    ctx.fillRect(-11 * s, -14 * s, 22 * s, 14 * s);
    ctx.fillStyle = '#a8875e';
    ctx.fillRect(-11 * s, -16 * s, 22 * s, 4 * s);
  }
  ctx.restore();
}

function drawRock(ctx, r, cam) {
  const x = r.x - cam;
  if (x < -80 || x > CANVAS_W + 80) return;
  const s = r.size;
  ctx.fillStyle = '#8b939c';
  ctx.beginPath();
  ctx.moveTo(x - 34 * s, GROUND_Y);
  ctx.lineTo(x - 26 * s, GROUND_Y - 30 * s);
  ctx.lineTo(x + 4 * s, GROUND_Y - 38 * s);
  ctx.lineTo(x + 32 * s, GROUND_Y - 18 * s);
  ctx.lineTo(x + 36 * s, GROUND_Y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#aab2bb';
  ctx.beginPath();
  ctx.moveTo(x - 26 * s, GROUND_Y - 30 * s);
  ctx.lineTo(x + 4 * s, GROUND_Y - 38 * s);
  ctx.lineTo(x + 12 * s, GROUND_Y - 14 * s);
  ctx.lineTo(x - 14 * s, GROUND_Y - 12 * s);
  ctx.closePath();
  ctx.fill();
  if (r.amount <= 0) {
    ctx.fillStyle = '#6f767e';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('×', x - 5, GROUND_Y - 44);
  }
}

function drawBush(ctx, r, cam) {
  const x = r.x - cam;
  if (x < -80 || x > CANVAS_W + 80) return;
  const s = r.size;
  ctx.fillStyle = '#2f6b2f';
  ctx.beginPath();
  ctx.arc(x - 18 * s, GROUND_Y - 16 * s, 20 * s, 0, Math.PI * 2);
  ctx.arc(x + 16 * s, GROUND_Y - 14 * s, 18 * s, 0, Math.PI * 2);
  ctx.arc(x, GROUND_Y - 28 * s, 22 * s, 0, Math.PI * 2);
  ctx.fill();
  // Berries show how much is left to pick.
  ctx.fillStyle = '#e84a63';
  for (let i = 0; i < r.amount; i += 1) {
    const bx = x - 22 * s + i * 14 * s;
    const by = GROUND_Y - (14 + (i % 2) * 16) * s;
    ctx.beginPath();
    ctx.arc(bx, by, 5 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCampfire(ctx, s, cam, t) {
  const x = s.x - cam;
  if (x < -160 || x > CANVAS_W + 160) return;
  ctx.fillStyle = '#7d838a';
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * 30, GROUND_Y - 4 + Math.sin(a) * 5, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#5d4128';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x - 20, GROUND_Y - 6);
  ctx.lineTo(x + 20, GROUND_Y - 14);
  ctx.moveTo(x + 20, GROUND_Y - 6);
  ctx.lineTo(x - 20, GROUND_Y - 14);
  ctx.stroke();
  const fl = 1 + Math.sin(t * 9) * 0.12 + Math.sin(t * 23) * 0.06;
  ctx.fillStyle = '#ff7a3c';
  ctx.beginPath();
  ctx.moveTo(x - 16, GROUND_Y - 10);
  ctx.quadraticCurveTo(x - 10, GROUND_Y - 52 * fl, x, GROUND_Y - 62 * fl);
  ctx.quadraticCurveTo(x + 10, GROUND_Y - 52 * fl, x + 16, GROUND_Y - 10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath();
  ctx.moveTo(x - 9, GROUND_Y - 10);
  ctx.quadraticCurveTo(x - 5, GROUND_Y - 34 * fl, x, GROUND_Y - 40 * fl);
  ctx.quadraticCurveTo(x + 5, GROUND_Y - 34 * fl, x + 9, GROUND_Y - 10);
  ctx.closePath();
  ctx.fill();
}

function drawShelter(ctx, s, cam) {
  const x = s.x - cam;
  if (x < -160 || x > CANVAS_W + 160) return;
  ctx.strokeStyle = '#6b4a2a';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(x - 58, GROUND_Y);
  ctx.lineTo(x + 10, GROUND_Y - 78);
  ctx.moveTo(x + 58, GROUND_Y);
  ctx.lineTo(x + 10, GROUND_Y - 78);
  ctx.stroke();
  ctx.fillStyle = '#8a6b3d';
  ctx.beginPath();
  ctx.moveTo(x - 64, GROUND_Y - 6);
  ctx.lineTo(x + 8, GROUND_Y - 84);
  ctx.lineTo(x + 66, GROUND_Y - 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#5d4128';
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i += 1) {
    ctx.beginPath();
    ctx.moveTo(x - 52 + i * 24, GROUND_Y - 18 - i * 12);
    ctx.lineTo(x - 44 + i * 24, GROUND_Y - 30 - i * 12);
    ctx.stroke();
  }
  ctx.fillStyle = '#3d2c17';
  ctx.beginPath();
  ctx.moveTo(x - 40, GROUND_Y);
  ctx.lineTo(x - 34, GROUND_Y - 34);
  ctx.lineTo(x + 30, GROUND_Y - 34);
  ctx.lineTo(x + 36, GROUND_Y);
  ctx.closePath();
  ctx.fill();
}

function drawWolf(ctx, w, cam, t) {
  if (!w.active) return;
  const x = w.x - cam;
  if (x < -120 || x > CANVAS_W + 120) return;
  const dir = w.x < 1200 ? 1 : -1;
  const bob = w.state === 'chase' ? Math.sin(t * 14) * 3 : Math.sin(t * 3) * 1.5;
  ctx.save();
  ctx.translate(x, GROUND_Y - 34 + bob);
  ctx.scale(dir, 1);
  ctx.fillStyle = '#6d7278';
  ctx.beginPath(); // body
  ctx.ellipse(0, 0, 46, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5b6066';
  ctx.beginPath(); // head
  ctx.ellipse(44, -14, 20, 14, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath(); // ears
  ctx.moveTo(34, -26);
  ctx.lineTo(38, -40);
  ctx.lineTo(46, -27);
  ctx.moveTo(48, -28);
  ctx.lineTo(54, -40);
  ctx.lineTo(58, -26);
  ctx.fill();
  ctx.fillStyle = '#8a8f96';
  ctx.beginPath(); // tail
  ctx.moveTo(-42, -6);
  ctx.quadraticCurveTo(-66, -22, -58, -34);
  ctx.quadraticCurveTo(-48, -20, -38, -10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#5b6066';
  ctx.lineWidth = 7;
  const legSwing = w.state === 'chase' ? Math.sin(t * 14) * 10 : 0;
  for (const [lx, ph] of [[-28, 0], [-12, 1], [14, 1], [28, 0]]) {
    ctx.beginPath();
    ctx.moveTo(lx, 12);
    ctx.lineTo(lx + (ph ? legSwing : -legSwing), 34);
    ctx.stroke();
  }
  // Eyes: they glow in the dark.
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath();
  ctx.arc(50, -17, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Health bar while it is hurt.
  if (w.hp < w.maxHp) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 34, GROUND_Y - 92, 68, 8);
    ctx.fillStyle = '#ff5a4a';
    ctx.fillRect(x - 33, GROUND_Y - 91, 66 * (w.hp / w.maxHp), 6);
  }
}

function drawPlayer(ctx, game, cam) {
  const p = game.player;
  const x = p.x - cam;
  const bob = p.moving && p.onGround ? Math.abs(Math.sin(p.walkPhase)) * 3 : 0;
  const y = p.y - bob;
  const flash = p.hurtT > 0 && Math.floor(game.t * 14) % 2 === 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(p.facing, 1);
  if (flash) ctx.globalAlpha = 0.45;
  // Legs.
  ctx.strokeStyle = '#3d2c1c';
  ctx.lineWidth = 7;
  const legSwing = p.moving && p.onGround ? Math.sin(p.walkPhase) * 9 : 0;
  ctx.beginPath();
  ctx.moveTo(-4, -34);
  ctx.lineTo(-4 + legSwing, 0);
  ctx.moveTo(6, -34);
  ctx.lineTo(6 - legSwing, 0);
  ctx.stroke();
  // Cloak.
  ctx.fillStyle = '#4a6b35';
  ctx.beginPath();
  ctx.moveTo(-14, -66);
  ctx.quadraticCurveTo(0, -74, 16, -64);
  ctx.lineTo(20, -30);
  ctx.lineTo(-18, -30);
  ctx.closePath();
  ctx.fill();
  // Belt + satchel.
  ctx.fillStyle = '#6b4a2a';
  ctx.fillRect(-15, -44, 32, 5);
  ctx.fillStyle = '#8a6b3d';
  ctx.fillRect(-20, -40, 10, 12);
  // Head + hood.
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath();
  ctx.arc(4, -76, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3d5c31';
  ctx.beginPath();
  ctx.arc(2, -78, 13, Math.PI * 0.7, Math.PI * 1.9);
  ctx.quadraticCurveTo(16, -92, 14, -76);
  ctx.closePath();
  ctx.fill();
  // Arm + axe (swings when gathering or fighting).
  const swingA = p.swingT > 0 ? -Math.sin((p.swingT / 0.28) * Math.PI) * 1.9 : -0.4;
  ctx.save();
  ctx.translate(10, -56);
  ctx.rotate(swingA);
  ctx.strokeStyle = '#e8b98a';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(16, 4);
  ctx.stroke();
  ctx.strokeStyle = '#6b4a2a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(16, 4);
  ctx.lineTo(34, -8);
  ctx.stroke();
  ctx.fillStyle = '#b9c1c9';
  ctx.beginPath();
  ctx.moveTo(34, -8);
  ctx.lineTo(48, -16);
  ctx.lineTo(44, -2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.restore();
  // Torch glow is drawn with the night lights, not here.
}

/** Night darkness + the warm pools of light (campfire, torch) cut through it. */
function drawNight(ctx, game, cam, phase) {
  if (phase.darkness <= 0.05) return;
  const lights = [];
  for (const s of game.structures) {
    if (s.kind === 'campfire') lights.push({ x: s.x - cam, y: GROUND_Y - 30, r: 260 });
  }
  if (game.player.torch) lights.push({ x: game.player.x - cam, y: GROUND_Y - 60, r: 170 });
  ctx.save();
  ctx.fillStyle = `rgba(8,12,34,${phase.darkness * 0.5})`;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.globalCompositeOperation = 'destination-out';
  for (const l of lights) {
    const g = ctx.createRadialGradient(l.x, l.y, 10, l.x, l.y, l.r);
    g.addColorStop(0, 'rgba(0,0,0,0.95)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Warm tint inside the light, drawn additively.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const l of lights) {
    const g = ctx.createRadialGradient(l.x, l.y, 10, l.x, l.y, l.r * 0.8);
    g.addColorStop(0, 'rgba(255,150,50,0.20)');
    g.addColorStop(1, 'rgba(255,150,50,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(l.x, l.y, l.r * 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function bar(ctx, x, y, w, h, frac, fill, label, value) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = '#222';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${label} ${value}`, x + 6, y + h - 4);
}

function drawHUD(ctx, game, phase) {
  const p = game.player;
  ctx.textAlign = 'left';
  // Health + hunger, top left.
  bar(ctx, 20, 18, 220, 20, p.health / 100, p.health > 30 ? '#58b368' : '#e05244', '❤', Math.round(p.health));
  bar(ctx, 20, 44, 220, 20, p.hunger / 100, p.hunger > 30 ? '#e8a33d' : '#e05244', '🍖', Math.round(p.hunger));
  // Day + clock, top centre.
  const clockX = CANVAS_W / 2 - 130;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(clockX - 2, 16, 264, 48);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 17px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`DAY ${game.day}  ·  ${phase.name.toUpperCase()}${game.world.rain ? '  ·  ☂ RAIN' : ''}`, CANVAS_W / 2, 36);
  ctx.fillStyle = '#333';
  ctx.fillRect(clockX + 10, 46, 240, 8);
  ctx.fillStyle = phase.name === 'night' ? '#7a86c8' : '#ffd94d';
  ctx.fillRect(clockX + 10, 46, 240 * (game.dayTime / DAY_LEN), 8);
  ctx.fillStyle = '#fff';
  ctx.font = '12px sans-serif';
  ctx.fillText('☀ day — 🌆 dusk — 🌙 night', CANVAS_W / 2, 62);
  ctx.textAlign = 'left';
  // Objective, top right.
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(CANVAS_W - 300, 16, 280, 48);
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 13px sans-serif';
  const objective = game.day > 3 ? 'You survived!' : `Survive ${NIGHTS_TO_WIN - game.stats.nightsSurvived} more night${NIGHTS_TO_WIN - game.stats.nightsSurvived === 1 ? '' : 's'} — build a campfire (1)`;
  ctx.fillText('GOAL', CANVAS_W - 288, 34);
  ctx.fillStyle = '#fff';
  ctx.font = '12px sans-serif';
  ctx.fillText(objective, CANVAS_W - 288, 52);
  // Inventory slots, bottom left.
  const inv = p.inv;
  const slots = [
    ['🪵', 'Wood', inv.wood],
    ['🪨', 'Stone', inv.stone],
    ['🫐', 'Berry', inv.berry],
  ];
  slots.forEach(([icon, label, count], i) => {
    const x = 20 + i * 92;
    const y = CANVAS_H - 66;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x, y, 82, 52);
    ctx.strokeStyle = '#ffe9a8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 0.5, y + 0.5, 81, 51);
    ctx.fillStyle = '#fff';
    ctx.font = '22px sans-serif';
    ctx.fillText(icon, x + 8, y + 28);
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(String(count), x + 42, y + 28);
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#cfe0ff';
    ctx.fillText(label, x + 8, y + 46);
  });
  if (p.torch) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(20 + 3 * 92, CANVAS_H - 66, 82, 52);
    ctx.fillStyle = '#fff';
    ctx.font = '22px sans-serif';
    ctx.fillText('🔥', 20 + 3 * 92 + 8, CANVAS_H - 38);
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#cfe0ff';
    ctx.fillText('Torch lit', 20 + 3 * 92 + 8, CANVAS_H - 20);
  }
  // Controls hint, bottom right.
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(CANVAS_W - 470, CANVAS_H - 40, 450, 26);
  ctx.fillStyle = '#dfe8ff';
  ctx.font = '12px sans-serif';
  ctx.fillText('A/D move · W jump · Click/E gather · Q eat · C craft · 1/2/3 build', CANVAS_W - 462, CANVAS_H - 22);
  // Crafting panel.
  if (game.craftOpen) drawCraftPanel(ctx, game);
  // Toasts.
  ctx.textAlign = 'center';
  game.messages.forEach((m, i) => {
    ctx.globalAlpha = Math.min(1, m.t);
    ctx.font = 'bold 14px sans-serif';
    const w = ctx.measureText(m.text).width + 24;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(CANVAS_W / 2 - w / 2, 78 + i * 30, w, 24);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(m.text, CANVAS_W / 2, 95 + i * 30);
    ctx.globalAlpha = 1;
  });
  ctx.textAlign = 'left';
  // Floating +1s.
  const cam = cameraX(game);
  for (const f of game.floats) {
    ctx.globalAlpha = Math.min(1, f.t);
    ctx.fillStyle = f.color;
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(f.text, f.x - cam, f.y - (1.4 - f.t) * 30);
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = 'left';
}

function drawCraftPanel(ctx, game) {
  const p = game.player;
  const x = CANVAS_W - 330;
  const y = 84;
  const w = 310;
  const h = 196;
  ctx.fillStyle = 'rgba(10,14,24,0.88)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#ffe9a8';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('CRAFTING  (C to close)', x + 14, y + 24);
  let rowY = y + 48;
  for (const [key, r] of Object.entries(RECIPES)) {
    const afford = (k) => {
      const inv = p.inv;
      return inv.wood >= r.wood && inv.stone >= r.stone && inv.berry >= r.berry;
    };
    const ok = afford(key);
    ctx.fillStyle = ok ? '#8fe6a0' : '#ff9a8a';
    ctx.font = 'bold 14px sans-serif';
    const cost = `${r.wood}🪵 ${r.stone}🪨${r.berry ? ` ${r.berry}🫐` : ''}`;
    ctx.fillText(`[${key === 'campfire' ? '1' : key === 'shelter' ? '2' : '3'}] ${r.name} — ${cost}`, x + 14, rowY);
    ctx.fillStyle = '#dfe8ff';
    ctx.font = '12px sans-serif';
    ctx.fillText(r.blurb, x + 14, rowY + 16);
    rowY += 48;
  }
}

function overlay(ctx, title, lines, accent) {
  ctx.fillStyle = 'rgba(8,12,24,0.72)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  ctx.font = 'bold 64px Georgia, serif';
  ctx.fillText(title, CANVAS_W / 2, 240);
  ctx.fillStyle = '#fff';
  ctx.font = '20px sans-serif';
  lines.forEach((line, i) => ctx.fillText(line, CANVAS_W / 2, 300 + i * 34));
  ctx.textAlign = 'left';
}

function drawTitle(ctx, game) {
  overlay(ctx, 'EMBERWOOD', [
    'A lone forager. A pine forest. Three nights to survive.',
    'Gather wood, stone and berries — build a campfire before dark.',
    'The wolf hunts at night. Fire keeps it away; a shelter mends you.',
    '',
    'A/D move · W jump · Click / E gather · Q eat berries · 1 campfire · 2 shelter · 3 torch · C craft',
    '',
    '— Press ENTER to begin —',
  ], '#ffb347');
}

function drawEnd(ctx, game) {
  if (game.screen === 'won') {
    overlay(ctx, 'YOU SURVIVED', [
      `Three nights in the Emberwood — dawn breaks on day ${game.day}.`,
      `Gathered ${game.stats.gathered} · built ${game.stats.crafted} · wolves driven off ${game.stats.wolvesDrivenOff}`,
      '',
      '— Press R to play again —',
    ], '#8fe6a0');
  } else {
    overlay(ctx, 'THE FOREST KEEPS YOU', [
      game.endReason || 'You did not survive the forest.',
      `You reached day ${game.day} · gathered ${game.stats.gathered} · built ${game.stats.crafted}`,
      '',
      '— Press R to try again —',
    ], '#ff7a6a');
  }
}

/** Draw one frame of the game. */
export function drawGame(ctx, game) {
  const cam = cameraX(game);
  const phase = phaseOf(game.dayTime);
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  drawSky(ctx, game, phase);
  drawHills(ctx, game, cam);
  drawGround(ctx, game, cam);
  for (const r of game.world.resources) {
    if (r.kind === 'tree') drawTree(ctx, r, cam, game.t);
    else if (r.kind === 'rock') drawRock(ctx, r, cam);
    else drawBush(ctx, r, cam);
  }
  for (const s of game.structures) {
    if (s.kind === 'campfire') drawCampfire(ctx, s, cam, game.t);
    else drawShelter(ctx, s, cam);
  }
  drawWolf(ctx, game.wolf, cam, game.t);
  drawPlayer(ctx, game, cam);
  // Particles: leaves, fireflies, rain, embers, chips.
  for (const pt of game.particles) {
    const a = Math.max(0, Math.min(1, pt.t / (pt.max || 1)));
    if (pt.kind === 'rain') {
      ctx.strokeStyle = `rgba(157,184,214,${a * 0.7})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(pt.x - cam, pt.y);
      ctx.lineTo(pt.x - cam - 4, pt.y + 14);
      ctx.stroke();
    } else {
      ctx.globalAlpha = pt.kind === 'firefly' ? 0.5 + 0.5 * Math.sin(game.t * 6 + pt.x) : a;
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - cam - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
      ctx.globalAlpha = 1;
    }
  }
  drawNight(ctx, game, cam, phase);
  if (game.screen === 'title') {
    drawTitle(ctx, game);
    return;
  }
  drawHUD(ctx, game, phase);
  if (game.screen === 'won' || game.screen === 'lost') drawEnd(ctx, game);
}
