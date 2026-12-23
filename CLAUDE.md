# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Vanilla JS Tetris on HTML5 Canvas: `index.html` (DOM + two canvases), `style.css`, `game.js` (all logic). No dependencies, no `package.json`, no build, no linter, no test suite. UI text and the README are in Spanish.

## Running

Open `index.html` directly, or serve the folder statically (preferred) and open `http://localhost:8000`:

```bash
python -m http.server 8000
```

There are no automated tests; verify changes by playing the game in a browser.

## Architecture (game.js)

- **Global mutable state**: `board`, `current`, `next`, `score`, `lines`, `level`, `paused`, `gameOver`, `lastTime`, `dropAccum`, `dropInterval`, `animId` are module-level `let`s, all (re)initialised in `init()`. The restart button calls `init()` directly, so any new state must be reset there.
- **Cell values double as color indices**: piece matrices in `PIECES` are filled with their type number (1–8: the 7 standard pieces plus type 8, the "tuerca", a 3×3 ring with an empty centre), `merge()` copies those values into `board`, and `drawBlock` looks them up in the active skin's palette (`skin.colors`). `PIECES` and every palette in `SKINS` (`COLORS` is the Retro one) must stay the same length; `randomPiece()` draws from `PIECES.length - 1`, so a new piece needs an entry in `PIECES` and in each palette.
- **Collision is the single rule check**: `collide(shape, x, y)` is used for movement, rotation (with kicks `[0,-1,1,-2,2]` in `tryRotate`), ghost projection (`ghostY`), gravity, and game-over detection in `spawn()`. Cells above the board (`y < 0`) are allowed.
- **Lock sequence**: `lockPiece()` → `merge()` → `clearLines()` (updates lines/score/level/`dropInterval`) → `spawn()` (promotes `next`, may call `endGame()`).
- **Loop**: `loop(ts)` runs on `requestAnimationFrame`, accumulates `dt` into `dropAccum`, applies gravity when it exceeds `dropInterval`, then redraws everything. Pause/game-over stop it via `cancelAnimationFrame(animId)`; resuming resets `lastTime` and calls `loop` directly.
- **Overlay** (`#overlay`) is shared by the PAUSA and GAME OVER states; its title/score text is set by `togglePause()` / `endGame()`.
- **Skins**: `SKINS` maps `retro`/`neon`/`pastel`/`pixel` to `{ colors, grid, ghostAlpha, drawCell }`; `applySkin()` swaps the active one, sets `data-skin` on `<html>` and redraws (also while paused or game over). Panel/board CSS colours are per-skin variables at the end of `style.css`. The preference is stored under `tetris-skin` and is not reset by `init()`. Neon blocks are pre-rendered sprites because `shadowBlur` is slow.

## Coupled constants

- A new skin needs an entry in `SKINS`, an `<option>` in `#skin-select` and a `:root[data-skin="..."]` block in `style.css`.
- `#board` canvas size in `index.html` must equal `COLS × BLOCK` by `ROWS × BLOCK` (300×600).
- `#next-canvas` (120×120) assumes a 4×4 grid of 30px cells, hard-coded as `NB = 30` and the `4` in `drawNext()`.
