'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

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
  const linesBefore = lines;
  clearLines();
  trackCombo(lines > linesBefore);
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
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = '#22222e';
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
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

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
  showGameOverRecords();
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
  resetRecordState();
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
  if (!board || gameOver) return; // sin partida en curso (inicio o game over) no hay teclas de juego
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

// ---- Records locales y pantalla de inicio ----
const RECORDS_KEY = 'tetris-records';
const MAX_RECORDS = 5;
const MAX_NAME = 12;
const KEY_GUARD_MS = 400;
const RESET_CONFIRM_MS = 4000;

const startScreen = document.getElementById('start-screen');
const gameOverRecords = document.getElementById('gameover-records');
const recordNotice = document.getElementById('record-notice');
const recordForm = document.getElementById('record-form');
const recordName = document.getElementById('record-name');
const resetBtns = document.querySelectorAll('.records-reset');

let combo = 0, maxCombo = 0;       // de la partida en curso
let pendingScore = null;           // puntuación que entra en el top y aún no se ha guardado
let gameOverAt = 0;
let resetTimer = null;
let storageOk = true;              // si localStorage falla, los records viven solo en memoria
let records = emptyRecords();
const freshKeys = new Set();       // teclas pulsadas ya con el game over en pantalla

function emptyRecords() {
  return { top: [], maxCombo: 0, maxLines: 0 };
}

function cleanName(name) {
  return [...name.trim()].slice(0, MAX_NAME).join('').trim() || 'Anónimo';
}

// Devuelve siempre un objeto válido: lo que no tenga la forma esperada se descarta
function parseRecords(raw) {
  let data;
  try { data = JSON.parse(raw); } catch (e) {}
  const mark = v => (Number.isSafeInteger(v) && v > 0 ? v : 0);
  const top = Array.isArray(data?.top) ? data.top : [];
  return {
    top: top
      .filter(r => typeof r?.name === 'string' && mark(r.score))
      .map(r => ({ name: cleanName(r.name), score: r.score }))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_RECORDS),
    maxCombo: mark(data?.maxCombo),
    maxLines: mark(data?.maxLines),
  };
}

function loadRecords() {
  if (!storageOk) return;
  try { records = parseRecords(localStorage.getItem(RECORDS_KEY)); }
  catch (e) { storageOk = false; }
}

function storeRecords() {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
    storageOk = true;
  } catch (e) { storageOk = false; }
}

// Un empate queda debajo del existente. Si no entra en el top, index === MAX_RECORDS
function insertRecord(top, entry) {
  const index = top.filter(r => r.score >= entry.score).length;
  return { index, top: [...top.slice(0, index), entry, ...top.slice(index)].slice(0, MAX_RECORDS) };
}

function trackCombo(cleared) {
  combo = cleared ? combo + 1 : 0;
  maxCombo = Math.max(maxCombo, combo);
}

function recordRow(record, i, current) {
  const li = document.createElement('li');
  li.classList.toggle('current', i === current);
  const cells = [['record-pos', `${i + 1}.`], ['record-player', record.name], ['record-score', record.score.toLocaleString()]];
  for (const [className, text] of cells) {
    const span = document.createElement('span');
    span.className = className;
    span.textContent = text;
    li.append(span);
  }
  return li;
}

// Con un guardado pendiente se muestra ya la fila provisional en su puesto
function renderRecords(current = -1) {
  let top = records.top;
  if (pendingScore !== null) {
    ({ top, index: current } = insertRecord(top, { name: cleanName(recordName.value), score: pendingScore }));
  }
  document.querySelectorAll('.records-list').forEach(list => {
    list.replaceChildren(...top.map((r, i) => recordRow(r, i, current)));
    if (!top.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'Aún no hay puntuaciones';
      list.append(li);
    }
  });
  document.querySelectorAll('.records-marks').forEach(p => {
    p.textContent = `Mejor combo: ${records.maxCombo} · Líneas máximas: ${records.maxLines}`;
  });
}

function showGameOverRecords() {
  gameOverAt = performance.now();
  freshKeys.clear();
  loadRecords();
  if (maxCombo > records.maxCombo || lines > records.maxLines) {
    records.maxCombo = Math.max(records.maxCombo, maxCombo);
    records.maxLines = Math.max(records.maxLines, lines);
    storeRecords();
  }
  const enters = score > 0 && insertRecord(records.top, { score }).index < MAX_RECORDS;
  pendingScore = enters ? score : null;
  recordName.value = '';
  recordNotice.textContent = enters ? '¡Entras en el top 5!' : '';
  recordForm.hidden = !enters;
  gameOverRecords.hidden = false;
  disarmReset();
  renderRecords();
  if (enters) recordName.focus();
}

function savePendingRecord() {
  if (pendingScore === null) return;
  loadRecords(); // otra pestaña puede haber guardado mientras tanto
  const { top, index } = insertRecord(records.top, { name: cleanName(recordName.value), score: pendingScore });
  pendingScore = null;
  records.top = top;
  storeRecords();
  recordForm.hidden = true;
  if (index >= MAX_RECORDS) recordNotice.textContent = '';
  else recordNotice.textContent = storageOk ? '¡Récord guardado!' : 'Sin almacenamiento: se perderá al cerrar';
  renderRecords(index);
}

// Se llama desde init(): cierra la pantalla anterior y prepara la partida nueva
function resetRecordState() {
  savePendingRecord();
  combo = 0;
  maxCombo = 0;
  disarmReset();
  gameOverRecords.hidden = true;
  startScreen.classList.add('hidden');
  document.activeElement?.blur(); // evita que Space reactive el botón pulsado
}

function disarmReset() {
  clearTimeout(resetTimer);
  resetBtns.forEach(btn => {
    btn.classList.remove('confirm');
    btn.textContent = 'Borrar records';
  });
}

resetBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const confirmed = btn.classList.contains('confirm');
    disarmReset();
    if (confirmed) {
      records = emptyRecords();
      storeRecords();
      renderRecords(); // un guardado pendiente sigue en pie, ahora sobre un top vacío
    } else {
      btn.classList.add('confirm');
      btn.textContent = '¿Seguro? Pulsa otra vez';
      resetTimer = setTimeout(disarmReset, RESET_CONFIRM_MS);
    }
  });
  // Mantener Enter pulsado no cuenta como segundo clic
  btn.addEventListener('keydown', e => { if (e.repeat) e.preventDefault(); });
});

// Las teclas que venían de la partida no deben escribir ni activar nada en el game over:
// se ignoran las que seguían pulsadas y, en los primeros instantes, Enter y las teclas de
// juego que escribirían como primer carácter del nombre.
document.addEventListener('keydown', e => {
  if (!gameOver) return;
  const tooSoon = performance.now() - gameOverAt < KEY_GUARD_MS
    && (e.code === 'Enter' || e.code === 'NumpadEnter' || (!recordName.value && ['Space', 'KeyX', 'KeyP'].includes(e.code)));
  if (e.repeat ? !freshKeys.has(e.code) : tooSoon) e.preventDefault();
  else freshKeys.add(e.code);
}, true);

document.addEventListener('keyup', e => {
  if (gameOver && !freshKeys.has(e.code)) e.preventDefault();
}, true);

recordName.addEventListener('input', () => renderRecords());
recordForm.addEventListener('submit', e => { e.preventDefault(); savePendingRecord(); });
document.getElementById('play-btn').addEventListener('click', init);

// La partida no arranca al cargar: init() se llama desde Jugar o Reiniciar
loadRecords();
renderRecords();
