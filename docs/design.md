# Studyverse: Design

**Tagline:** Our little world grows as we grow.

A cozy top-down pixel-art game for exactly two people, me and my partner.
Real focus time powers a shared island: we study side by side when we can, and build our home and farm together.
It also works as a flexible study tracker for any subject.

This is a private game, not a public product. There is no sign-up, no strangers, no leaderboards.

## Product principles

1. The island must feel like a real game, not a dashboard.
2. Made for two. Every feature should feel better with your partner, and still work when you play alone.
3. Users can study anything. Subjects are created by the user, never preset.
4. Study modes are optional labels with timer presets, not restrictions.
5. Focus effort and personal milestones are rewarded separately.
6. No forced quizzes or structured courses.
7. No harsh streaks. Nothing dies, wilts or gets sad during a break. Studying alone is never penalised.
8. Progress is saved reliably, on the device first and synced when online.
9. Laptop browser first. Phones are a later nice-to-have.
10. Built with free tools only ($0 budget).

## The core hook: focus powers the world

Before each session the player chooses what the session powers:

| Power | Effect when the session completes |
|---|---|
| **Explore the mist** | Your pet scouts into the mist while you study. The mist pulls back and reveals new land, sometimes with a creature or a find. |
| **Grow the garden** | Every planted plot on the shared farm grows one stage. |
| **Restore** (later) | Repairs broken places such as the bridge. |

The mist and the farm are shared, so either player's sessions move them forward.
Breaks are playtime: walk, plant, decorate, meet creatures, visit each other, then return to the desk.

## Playing together

We are online at the same time sometimes and at different times otherwise. Both must feel good.

### When both are online (live)

- The partner's character walks around the island in real time, with their pet.
- The library has **two desks side by side**. When one of us starts a session, our character sits down; the other sees our subject, mode and time left above the desk.
- **Together bonus:** active minutes where both sessions overlap earn a small extra. Hearts float between the desks and the two pets curl up together.
- Small gestures with no cost: wave, and a "good luck" or "well done" reaction on the partner's desk.

### When playing apart

- The island keeps everything both of us did. On opening the game you see a short welcome note: what your partner studied, built, planted or put in the jar since you last played.
- The journal has a **Together** tab: both players' recent sessions and shared weekly minutes.
- The partner's character rests in the cottage (or at their desk if they are mid-session on another device).

## Economy (kept small on purpose)

Each player earns on their own; the shared world is funded on purpose.

- **Focus XP** (per player): 1 per 2 active minutes, plus a +3 completion bonus for sessions of 15 min or more. Raises the player's level and their pet's level.
- **Coins** (per player): 1 per 5 active minutes, plus +2 when the session completes. Spent on personal things: seeds, desk decorations, outfits later.
- **Shared jar**: a jar outside the cottage. Either player can put any amount of their own coins in. The jar pays for shared things: home furniture, more farm plots, later bigger upgrades. Coins in the jar cannot be taken back out, so it feels like a gift.
- **Together bonus**: overlapping active minutes earn +25% XP and coins for both players. Starting value; rebalance after playtesting.
- **Milestones** (user-defined, self-marked): give **items** (rare seeds, decorations), not another XP type.
- **Gentle daily taper**: after 4 hours of focus in one day, new rewards are halved with a kind "rest up" message. Nothing is blocked.
- Ending a session early keeps rewards for the active minutes already done (minimum 5 min). The power effect only happens on completion.

All reward maths, including the together bonus, lives in `src/logic/rewards.ts`.

## What belongs to whom

| Per player | Shared (the island) |
|---|---|
| Character look and pet | Mist progress and creatures found |
| Subjects, topics, sessions, notes | Farm plots and what grows in them |
| XP, level, own coins, seeds | The jar and everything bought with it |
| Settings (daily goal, sound) | Home furniture and where it stands |
| The current session (timer) | Together log (what each of us did, for the welcome note) |

Each player can only change their own data. Shared things change through game actions (plant, deposit, place furniture, finish a session with a power).

## Study system

- **Subjects**: name and colour, plus optional topics. Users create, rename, archive and delete them.
- **Modes**: Study, Revision, Practice, Reading. Each is a label with a default length; a timer can start with no mode at all.
- **Lengths**: 15, 25, 30, 45, 50, 60 minutes, or custom (5 to 180).
- **Pomodoro**: optional break reminder after each session.
- **Session notes**: optional one-line note after completion.
- **Journal**: today, this week, all time, per-subject totals, recent sessions, and the Together tab.
- **Goals**: a daily target in minutes; a shared weekly goal comes with the Together release.

## World

Island map (five areas, built on a 76x56 tile island; main street runs east-west and joins them all; the Map button or M shows the whole island with where we both are):

| Area | Where | What it is |
|---|---|---|
| Shared cottage | Left building (brown roof) | Our home (built, 26x14 tiles): bedroom with a double bed and the wardrobe (opens the character panel), living room with a fireplace and two sofas, kitchen with a dining table. Bitglow Pixel Interior furniture. Furniture catalogue (built): the Decorate button or the catalogue on the coffee table sells 31 pieces (plants, lamps, seating, tables and storage, rugs, pictures) for 5 to 35 coins, paid from your own coins until the shared jar exists. Pieces go straight into the house; either player can place, move or put away anything, and the layout is shared through `island/home` in Firebase. |
| Library | Next door to the house (blue roof) | Where we study: two desks side by side, bookcases (journal), reading corners with armchairs and a globe, pets sit with us. |
| Shared garden | Lower-left, the fenced area | Reuses the fence and the three round plots; more plots unlock as the island grows. Seeds, flowers, vegetables, decorations, harvest for coins. Crops never wilt; they wait. |
| Relaxation area | Lower-middle | Small pond with a bridge, bench, flowers and a picnic spot, with sitting spots for two. A place to hang out between sessions. |
| Marketplace | Future expansion | A little shop: spend coins on furniture, outfits, seeds and decorations. |

- Beyond the map: the path east into the **Mistwood** (fogged), with the jar near the centre.
- Characters: modern, student-like people (LimeZu's Modern Interiors free characters, no tools or costumes). Each player picks one of 4 characters (Amelia, Alex, Adam, Bob) plus a hair colour and a top colour, synced so the other sees it. Until chosen, seat one is Amelia and seat two is Alex.
- Pets: Pip the fox for one player; the other player picks a pet too. Pets follow, idle, react to petting, sit with you while you study and level up with Focus XP. Never sad, never punish absence.
- Creatures: the Mossling, found in the mist and befriended.
- Day and night follow each player's real local clock.

## Releases

1. **The Living Island** (built): one player, local saves, island, library, mist, garden, journal, real art packs.
2. **Together** (in progress; presence and two desks built): live partner timer, together bonus, the jar, welcome note, Together journal tab, character creator.
3. **Our home grows**: cottage interior with furniture, shared garden with seeds and harvest, relaxation area, more mist regions and creatures, a shared weekly goal, quests that never expire, music and sounds (Ninja Adventure pack).
4. **Marketplace**: the shop for furniture, outfits, seeds and decorations.
5. **Learning tools**: spaced repetition flashcards, revision reminders, deeper analytics.

## Technical direction

| Part | Choice | Why |
|---|---|---|
| Game engine | Phaser 4 | Tilemaps, sprites, animations, Arcade physics, camera |
| UI | React 19 + TypeScript | Menus, study panel, journal |
| Shared state | Zustand (with `persist`) | Read by both React and Phaser; local copy keeps working offline |
| Sync and presence | **Firebase Realtime Database** (free Spark plan) | Shared island, live partner position and timer, built-in presence and offline cache; never pauses |
| Sign-in | Firebase Authentication with Google sign-in; database rules allow only our two accounts | Private by design |
| Build | Vite | Fast, static output |
| Hosting | A free static host | GitHub Pages, Cloudflare Pages or Firebase Hosting |
| Art | Sprout Lands (main) and Mystic Woods packs, plus pieces drawn in code | Non-commercial licences, fine for a private game |
| Maps | Generated in code for now | Tiled maps later |

Rules that keep sync simple and safe:

- The timer stays timestamp-based, so the partner's countdown is computed from `startedAt` and pause time, never streamed every second.
- Live position updates a few times a second at most and only while both are online.
- The game works fully offline; changes queue locally and sync when back online.
- Saved data keeps its `version` field; the current single-player save migrates into "player one" of the shared world.

### Sync service options (all have a free plan; checked December 2026)

**Decision (2026-12-09): Firebase.** Supabase's free projects pause after a week of low activity, which would punish breaks such as exams. Firebase is free but not open source; we accept that.

| Option | Good | Watch out |
|---|---|---|
| **Firebase Realtime Database** (Spark plan) | Built-in presence ("is my partner online"), offline cache, no server code, 100 simultaneous connections is plenty for two | Google service, not open source |
| **Supabase** (Free plan) | Open source, Postgres, realtime channels with presence | Free projects pause after about a week of low activity and must be restored by hand from the dashboard |
| **Cloudflare Durable Objects** (Workers Free) | Very flexible, free SQLite storage | We would write and run our own server code |
