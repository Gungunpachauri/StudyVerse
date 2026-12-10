# Studyverse

A cozy top-down pixel-art game for two, where real focus sessions power a shared island.

Sit down at the library desk to start a study session. Finishing it earns Focus XP and coins, clears the mist so the island grows, and makes the garden bloom. Breaks are never punished: nothing dies, wilts or expires.

## What's in it so far

- **The island**: walk around (WASD or arrow keys, or tap to move), pet Pip the fox, sit on benches, have a picnic, a real-time day and night sky.
- **Study sessions**: a timestamp-based focus timer at the library desk, rewards, and a journal of subjects, topics and milestones.
- **Characters**: four bases with hair and top colours to choose from.
- **Playing together**: sign in with Google, invite your partner, and see each other walk around the island live (Firebase Realtime Database).
- **A house to share**: buy furniture with coins from the catalogue, place and move it; the furniture is shared between both players.
- **Sitting and lying down**: sofas, chairs, armchairs and the bed.
- **Island map**: press M.

## Tech

Vite, React 19, TypeScript, Phaser 4, Zustand, Firebase (free Spark plan), Vitest.

- `src/logic/`: pure game rules (rewards, time, characters, furniture), unit tested.
- `src/store/`: the single Zustand store, saved to localStorage.
- `src/game/`: Phaser scenes and art loading.
- `src/ui/`: React overlays (HUD, panels).
- `src/net/`: Firebase sign-in and live sync.

## Art

The game uses free pixel-art packs (credits in [`public/art/CREDITS.md`](public/art/CREDITS.md)). Their licences do not allow sharing the files, so the art is **not** in this repository and the game will not run from a fresh clone without it.

## Running it locally

```
npm install
npm run dev      # starts the game at http://localhost:5173
npm test         # reward and game-rule tests
npm run typecheck
```

Live play needs a Firebase project: put its web config in `.env.local` (see `src/net/firebase.ts` for the variable names) and publish `database.rules.json`.
