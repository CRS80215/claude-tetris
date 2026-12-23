'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

// Paleta del skin Retro; las de los demás skins están en SKINS
const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - pale blue
  '#ffb74d', // L - orange
  '#b0bec5', // tuerca - gris metálico
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8,8],[8,0,8],[8,8,8]],                  // tuerca (reto): el hueco central queda cerrado al fijarse
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * (PIECES.length - 1)) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  // save/restore: lo que cambie el skin (alpha, trazos...) no afecta a otros dibujos
  context.save();
  context.globalAlpha = alpha ?? 1;
  skin.drawCell(context, x * size + 1, y * size + 1, size - 2, skin.colors[colorIndex]);
  context.restore();
}

function drawGrid() {
  ctx.strokeStyle = skin.grid;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, skin.ghostAlpha);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  // endGame() no puede cancelar el frame que se está ejecutando: el bucle se detiene aquí
  if (gameOver) return;
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  dropInterval = 1000;
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);

// ---- Tema claro/oscuro (solo afecta la página; la sección del juego siempre es oscura) ----
const THEME_KEY = 'tetris-theme';
const themeBtn = document.getElementById('theme-toggle');

function applyTheme(theme) {
  const light = theme === 'light';
  if (light) document.documentElement.setAttribute('data-theme', 'light');
  else document.documentElement.removeAttribute('data-theme');
  document.getElementById('theme-icon').textContent = light ? '☀️' : '🌙';
  document.getElementById('theme-label').textContent = light ? 'Light' : 'Dark';
  themeBtn.setAttribute('aria-pressed', String(light));
}

function savedTheme() {
  try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; }
  catch (e) { return 'dark'; }
}

themeBtn.addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  applyTheme(next);
  try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
  themeBtn.blur(); // evita que Space reactive el botón
});

applyTheme(savedTheme());

// ---- Skins (apariencia de la sección del juego; el resto de colores está en style.css) ----
// drawCell recibe la esquina y el lado del bloque en píxeles, ya sin el margen de la celda
const SKIN_KEY = 'tetris-skin';
const skinSelect = document.getElementById('skin-select');

const SKINS = {
  retro: { colors: COLORS, grid: '#22222e', ghostAlpha: 0.2, drawCell: drawRetroCell },
  neon: {
    colors: [null, '#00f0ff', '#fff01f', '#d53cff', '#39ff14', '#ff3158', '#3d7bff', '#ff8a1f', '#e6f1ff'],
    grid: '#1c1c30',
    ghostAlpha: 0.35,
    drawCell: drawNeonCell,
  },
  pastel: {
    colors: [null, '#a5dfe6', '#fbe59b', '#d6b8ea', '#b5e2b8', '#f7b2b7', '#b3c9f2', '#fccba0', '#c5c9d6'],
    grid: '#eadfee',
    ghostAlpha: 0.4,
    drawCell: drawPastelCell,
  },
  pixel: {
    colors: [null, '#29adff', '#ffd927', '#a84fc4', '#00c950', '#ff004d', '#5c74e0', '#ff9000', '#a3a7b0'],
    grid: '#1b2340',
    ghostAlpha: 0.3,
    drawCell: drawPixelCell,
  },
};

let skin = SKINS.retro;

function drawRetroCell(context, px, py, side, color) {
  context.fillStyle = color;
  context.fillRect(px, py, side, side);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(px, py, side, 4);
}

// shadowBlur es caro: cada bloque neon se dibuja una sola vez por color y tamaño, y luego se copia
const NEON_GLOW = 10;
const neonSprites = new Map();

function neonSprite(color, side) {
  const key = `${color}/${side}`;
  if (!neonSprites.has(key)) {
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = side + NEON_GLOW * 2;
    const sctx = sprite.getContext('2d');
    sctx.strokeStyle = color;
    sctx.lineWidth = 2;
    sctx.shadowColor = color;
    sctx.shadowBlur = NEON_GLOW;
    sctx.strokeRect(NEON_GLOW + 2, NEON_GLOW + 2, side - 4, side - 4);
    sctx.shadowBlur = 0;
    sctx.globalAlpha = 0.35;
    sctx.fillStyle = color;
    sctx.fillRect(NEON_GLOW + 3, NEON_GLOW + 3, side - 6, side - 6);
    neonSprites.set(key, sprite);
  }
  return neonSprites.get(key);
}

function drawNeonCell(context, px, py, side, color) {
  context.drawImage(neonSprite(color, side), px - NEON_GLOW, py - NEON_GLOW);
}

function roundedPath(context, px, py, w, h, radius) {
  context.beginPath();
  context.moveTo(px + radius, py);
  context.arcTo(px + w, py, px + w, py + h, radius);
  context.arcTo(px + w, py + h, px, py + h, radius);
  context.arcTo(px, py + h, px, py, radius);
  context.arcTo(px, py, px + w, py, radius);
  context.closePath();
}

function drawPastelCell(context, px, py, side, color) {
  roundedPath(context, px, py, side, side, 8);
  context.fillStyle = color;
  context.fill();
  // borde interior: separa el bloque del fondo claro
  roundedPath(context, px + 0.75, py + 0.75, side - 1.5, side - 1.5, 7.25);
  context.strokeStyle = 'rgba(90,70,110,0.35)';
  context.lineWidth = 1.5;
  context.stroke();
  // brillo
  roundedPath(context, px + 5, py + 4, side - 10, 5, 2.5);
  context.fillStyle = 'rgba(255,255,255,0.55)';
  context.fill();
}

// Textura de 7×7 "píxeles": + luz, - sombra, . color base
const PIXEL_TEXTURE = [
  '++++++-',
  '+.....-',
  '+.++.--',
  '+.+.-.-',
  '+..-..-',
  '+.-...-',
  '-------',
];

function drawPixelCell(context, px, py, side, color) {
  const dot = side / PIXEL_TEXTURE.length;
  context.fillStyle = color;
  context.fillRect(px, py, side, side);
  PIXEL_TEXTURE.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] === '.') continue;
      context.fillStyle = row[c] === '+' ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.35)';
      context.fillRect(px + c * dot, py + r * dot, dot, dot);
    }
  });
}

function applySkin(name) {
  // keys() y no `in`: descarta también claves heredadas como "constructor"
  const id = Object.keys(SKINS).includes(name) ? name : 'retro';
  skin = SKINS[id];
  document.documentElement.setAttribute('data-skin', id);
  skinSelect.value = id;
  // en pausa o game over el bucle está parado; antes de la primera partida no hay nada que dibujar
  if (current) draw();
  if (next) drawNext();
}

function savedSkin() {
  try { return localStorage.getItem(SKIN_KEY); }
  catch (e) { return null; }
}

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value);
  try { localStorage.setItem(SKIN_KEY, skinSelect.value); } catch (e) {}
  skinSelect.blur(); // evita que las flechas cambien el skin en vez de mover la pieza
});

// Si se abre con el ratón y se cierra sin cambiar de skin no hay `change` y el foco se queda en el
// selector: la siguiente tecla lo suelta y llega al juego. Sin soporte de :open se supone abierto.
let skinPointerFocus = false;
skinSelect.addEventListener('pointerdown', () => { skinPointerFocus = true; });
skinSelect.addEventListener('blur', () => { skinPointerFocus = false; });

skinSelect.addEventListener('keydown', e => {
  const closed = CSS.supports('selector(:open)') && !skinSelect.matches(':open');
  if (skinPointerFocus && closed) {
    e.preventDefault();
    skinSelect.blur();
    return;
  }
  // con el selector en uso las teclas son suyas: Space lo abre y P busca "Pastel", no juegan
  e.stopPropagation();
  if (e.code === 'Escape') skinSelect.blur();
});

applySkin(savedSkin());

init();
