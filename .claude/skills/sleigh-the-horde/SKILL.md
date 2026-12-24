---
name: sleigh-the-horde
description: Get up to speed on Sleigh the Horde (Snowball of Doom), the Christmas snow globe game in this repo, then run, change, debug, test and release it. Use when starting work here, when asked how the game or its code works, or before changing its rules, stages, looks, sounds, saving or tests.
---

# Working on Sleigh the Horde

A phone game: roll a snowball round a snow globe, swallow gingerbread men, throw the ball and bounce it off the glass before thieves carry off the
presents. Three.js, TypeScript and Vite. No server, and no art or sound files: everything is made in code.

If you were asked to explain the project, read this page, then `src/config.ts` and the "Play" part of `NOTES.md`, and answer in plain words.

## Start
```bash
npm install
npm run dev        # play it on this computer
npm run phone      # play it on a phone on the same Wi-Fi (Ctrl+C stops it)
```

## Where things are
| To change | Open |
|---|---|
| Any number: speeds, sizes, timers, the six stages, helpers | `src/config.ts` (start here) |
| The rules: rolling, throwing, bouncing, thieves, the boss, winning | `src/sim.ts` |
| What you see: camera, models, particles, animation | `src/view.ts` |
| Textures, materials, the desk and sky | `src/look.ts` |
| Touch and keys, menus, hints, jokes, the main loop | `src/main.ts` |
| Page layout and menu styling | `index.html`, `src/style.css` |
| Sound effects and music | `src/audio.ts` |
| Saving stars, settings and the unfinished run | `src/save.ts`, `src/store.ts` |
| The computer players that measure difficulty | `src/bot.ts`, `bots/` |

## How it fits together
`frame()` in `src/main.ts` runs on every screen refresh:
1. Your thumb sets `sim.hold`, `sim.wantX` and `sim.wantZ`. Lifting it calls `sim.release()`.
2. `sim.tick()` moves the rules on by exactly 1/60 s, as many times as needed.
3. The rules report what happened as events (`EVENT.bank`, `EVENT.score`, ...). `react()` answers with words and sound, `view.events()` with
   particles.
4. `view.draw()` draws it.

**The rules never touch the screen.** `sim.ts` has no Three.js, no page and no `Math.random`, so bots can play thousands of games without a browser,
and the same seed always plays the same way. Keep it like that.

### Reading `sim.ts`
- Things live in parallel lists, for speed. Ball `b` is `ballX[b]`, `ballZ[b]`, `ballRadius[b]`; toy `i` is `foeX[i]`, `foeKind[i]`; pudding or crate
  `i` is `propX[i]`, `propKind[i]`. `heldBall` is the ball in your hands.
- Loops use `b` for a ball, `i` for a toy or prop, `dt` for seconds passed, `s` for the `Sim`.
- X is right, Z is towards the player, Y is up. The tree stands at 0, 0. Distances are metres.
- `path()` predicts a throw. The arrows, the gold markers and the bonus pay all use it, so what is promised is what is paid.

## Debug
- Open the browser's developer tools. Breakpoints work on the real TypeScript, on the public page too.
- `__game` in the console is the running game: `__game.sim.recalled`, `__game.sim.gifts = 8`, `__game.view`.
- Address options, joined with `&`: `?stage=3`, `?seed=5` (same game again), `?speed=0.2` (slow motion), `?autoplay` (a bot plays), `?stress`
  (a full crowd), `?demo` (the trailer).
- A strange moment: note the stage and seed, then replay it with `?stage=..&seed=..&speed=0.2`.

## Change it safely
1. `npm run format` tidies the code, `npm run check` finds type and layout mistakes. One statement per line, whole words for names.
2. **Changed a rule or a number?** `npm run bots` (a minute or two). One stage only: `node bots/check.ts 100 3`. Four checks
   already fail: tiny throws win too often on stage 1, stage 3 is slightly too easy, a one-trick plan matches varied play on stage 5, and the summary
   line that follows from those. Anything else is new.
3. **Changed anything a player sees or touches?** `npm run build`, then `npm run test:part touch` (also `save`, `rough`, `show`, `stress`), and
   `npm run test:sound`. Pictures land in `shots/`: look at them. Run `touch` alone: it times real turns, and a busy computer makes "drag left turns it
   round" fail.
4. Say what you checked and what you did not. Only a person can judge fun, feel and sound.

### Common jobs
- **Tune or add a stage:** `STAGES` in `src/config.ts`. Saves hold one entry per stage, so add new ones at the end, then run bots and `save`.
- **Add a sound:** `voices()` in `src/audio.ts`, then `play('name')` in `react()`.
- **Add something that happens:** a new number at the end of `EVENT` in `src/sim.ts`, `this.emit(...)` where it happens, then answers in `react()`
  and `view.events()`.
- **Save a new field:** the lists above `save()` in `src/sim.ts`, and a check in `load()`. Old saves must still open. `src/save-names.ts` keeps the
  short names existing saves use: never change those.

## Decisions already made
- The whole round globe is always in view. No zooming, no camera that follows the ball: tried, and it was harder to play.
- The picture never rattles. A hit is one soft nudge of about 3 px (`View.punch`).
- Toy-like look. Dry, dark, office-style jokes. Never about race, nationality, religion, gender, sexuality, disability or bodies, and no real
  people or brands.
- No ads, no accounts, no tracking.
- It must run on a phone, played with one thumb.

## Release
`main` is the code; `gh-pages` holds only the built page. **Release only when the owner asks.** Commit, push `main`, then `npm run release`. After about a
minute, open https://hemstreet.github.io/sleigh-the-horde/ and play it.

`NOTES.md` has the full rules, the bot results and the known weak spots.
