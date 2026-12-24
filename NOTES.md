# Sleigh the Horde: Snowball of Doom

## The ideas this game stands on (decided before coding, 2026-12-23)
1. **A snow globe.** Round field, curved glass. A shallow throw runs round the rim; a straight one comes back at you.
2. **Thieves.** The horde climbs out all round the rim, walks to the tree, takes a present and runs. Lose them all and you lose.
   A runner is worth a small, quick throw *now*.
3. **Nobody stays in a snowball.** Passengers hold on for a few seconds, then climb out. So the ball has a peak, several times a minute.
4. **Throws add up.** Anything that lands before the last throw settles joins the same haul. Hauls shove the crowd back.
5. **The arena is the powder.** Christmas puddings are round bombs: small balls push them, bigger throws light them, and one sets off the next. Crates leave something that changes your next throw.
6. **The bounce is the skill.** Toys the gold line will hit after a bounce carry a gold marker, and pay 3 extra each when they are hit. Lucky ones pay the plain price. Under 1 m it goes splat instead. Your own rebound can be caught.
7. **What's inside matters.** Boxes tick and explode, sleds are rockets, baubles go bang on the glass, snowmen are free snow.

Fixed before measuring: a **satisfying throw** recalls 6 or more toys. Human-like bot: sees the globe 0.35-0.7 s late, one order at a time, aims with error.


Roll the recalled toys into a snowball inside a snow globe, then let go and bowl it through the rest. Six stages of about a minute.

## Run it
New here? Start with `.claude/skills/sleigh-the-horde/SKILL.md`.
- `npm install` once, then `npm run dev` on the Mac, or `npm run phone` for the phone on home Wi-Fi (Ctrl+C stops it).
- Address options: `?demo` (20 s trailer), `?stage=3`, `?seed=5`, `?autoplay`, `?speed=0.2`, `?stress`. `?stage` opens a stage without unlocking it.
- `npm run bots` (about 90 s at the default 100 runs, 3 min at 200) checks every gate. `node bots/check.ts 400 3` checks one stage.
- `npm run build`, then `npm run test:part touch`, `save`, `rough`, `show` or `stress`, and `npm run test:sound`. Stills go to `shots/`. Run `touch` by itself: it times real turns.

## Play
- Drag anywhere to roll. **Lift to let go.** Mac: hold arrows or WASD, let go to throw; P pauses, E shakes.
- The arrows follow the real rule up to the second bounce: orange before the glass, **gold after it, where marked toys pay 3 extra**. A white ring at the glass means the ball is too small and will go splat.
- Fill the quota on the brass plate before every present is gone. A thief stands in a red ring under his present; knock him over or roll him up and it goes back.
- The dots round the ball are how long the passengers will hold on. Red means they're climbing out, or a box is about to go off.
- **Bouncing:** a hard hit on the glass counts, running along the rim doesn't. Between the first and the second bounce, every toy that carried a gold marker when you let go pays 3 extra. The arrows, markers and pay share one routine (`Sim.path`). Passengers always count once.
- **Catching:** roll into your own ball after it has bounced and you have it back, with a bounce already in it.
- **A throw that hits nobody counts for nothing:** everyone aboard gets out.
- **Snow makes seats.** A small ball on bare ground has room for two or three.
- **Puddings:** roll into one to push it. A ball of 0.75 m or more lights it; it goes off after 0.4 s, 2.3 m wide, and lights any pudding or crate in reach. It gets you too.
- **Crates** (thrown at, blown up, or run over with a 1 m ball): rocket, three for one, brandy. The ball changes colour until you throw it.
- A haul is everything until the last ball and fuse have settled, 5 s at most. Every 30 shoves the crowd back; every 40 brings a lost present home.

| Stage | What changes |
|---|---|
| 1 First Day | roll, let go, bounce, stop thieves, two puddings and a crate |
| 2 Handle With Care | boxes tick in your ball: 4.2 s, then they go off in your hands. Thrown, they make the bang bigger |
| 3 Slippery When Sued | ice at the rim: no snow there, but throws run round and round. Baubles go bang at the glass. Sleds are rockets |
| 4 Middle Management | managers knock lumps off a small ball. Snowmen are a big ball in one gulp |
| 5 Restructuring | the globe is tilted every 8 s: throws curve, downhill is faster, and the puddings roll off by themselves |
| 6 The Regional Manager | snow does nothing to him. A pudding beside him hurts, and so does a ball with boxes in it |

**Stars:** finish, lose few presents, one big haul (shown live under the plate). **Helpers** (take one): Sticky mitts at 3 stars, Split shift at 6, The Shake at 10.

## Feel: the moments and their answers
Everything here reads the rules' events and never changes them, so the bots stay valid. All of it starts in the same frame.
1. Thumb down: the ball gives, the elf digs in, a soft crunch. 2. Rolling: he leans, snow flies, the rumble follows size and speed. 3. Swallowing: a gulp that climbs in tune with each passenger, a swell.
4. Letting go: the ball stretches along the throw, he dives, the camera eases back a touch. **No wind-up**, because quick response is what playtesting liked. 5. Hitting: snapping biscuits, a count over the ball that turns gold after a bounce.
6. **Bouncing:** the ball squashes against the glass, the glass flashes (gold, then red-orange) with a ring running outwards, a glass note rises a step, the globe leans very slightly. **The picture never rattles:** playtesting found the old shaking jarring, so every hit is one soft push of at most about 3 px (`View.punch`), and hits close together do not add up. 7. Splat: a dull one, a pale flash. 8. Catching: two notes, a swell.
9. A thief: red ring, two uneasy notes in the music, the plate's present jumps. 10. Puddings: each in a chain is higher than the last, from the third with a short slow-down. 11. Every 30 in a haul: a fanfare, a shove, the tree lights up; time slows for 0.1 s only when the haul reaches what the third star asks for. 12. Last presents: heartbeat, plate trembles. 13. Win and lose.

## Look, sound, speed
- `src/look.ts` draws every texture at the start: one sheet of eight materials shared by all models, the room in the reflections, the sky inside the globe, the desk. The snow is a shader over the rules' own grid, with a crisp trodden edge.
- `src/audio.ts`: effects and an original waltz for music box, plucked strings, bells, brush, drum and horns, which join as a haul grows. `tests/sound.ts` renders it offline: highest peak 0.88 with everything at once, no clipping. The music at mid level peaks in loudness at -23.7 dB, against -22 dB for the quietest of ten key effects. At full strength (-19.9 dB) it is louder than the quieter ones.
- Quality steps down by itself, for good, after about 75 slow frames: fewer pixels, then round shadows and half the snowflakes, then fewer sparks. 60 fps in the worst crowd on this Mac, but the Mac was shared.

## Saving
One object, `sth.snow`, through `src/store.ts`: stars, best haul, best time, helper, mute and the run in progress (6-7 KB). Saved on pause, on leaving, and every 2 s; a win or loss is kept the moment it happens. The first toy's save (`sth.snow.run`) is ignored. Damaged parts are dropped one by one. A run
saved by an older version is dropped, stars are kept. The pause screen says where it's kept, or that it can't be.

## Bots (200 runs a stage, all checks pass)
Both see late (0.35-0.7 s) and aim off by about 10 degrees. **Coarse** (`src/bot.ts`) changes its mind twice a second and works out bounces. **Steady** (`bots/steady.ts`) steers all the time and works nothing out.

| Stage | Coarse | its best one-trick plan | full ball | tiny | Steady | its best plan without thinking | satisfying throws a minute |
|---|---|---|---|---|---|---|---|
| 1 | 76% | size 1.3, 78% | 62% | 31% | 94% | vacuum, 83% | 9.9 |
| 2 | 57% | size 1.1, 54% | 0% | 18% | 56% | vacuum, 36% | 11.4 |
| 3 | 43% | timer 5 s, 38% | 1% | 4% | 66% | vacuum, 48% | 9.7 |
| 4 | 53% | size 1.3, 47% | 5% | 6% | 64% | vacuum, 45% | 10.7 |
| 5 | 53% | size 1.1, 46% | 2% | 7% | 52% | vacuum, 47% | 11.4 |
| 6 | 58% | size 1.1, 49% | 4% | 27% | 72% | vacuum, 48% | 7.4 |

On 250 other seeds Coarse won 78, 56, 43, 54, 50 and 59%, tiny 27, 14, 4, 5, 7 and 32%, and no plan tried there (five of eleven) beat it after stage 1.
**What closed the tiny-throws gate:** bounces that pay, small balls that splat, a quota to match, and presents that come back for hauls of 40. The limit is untouched.
**Changed in the bots because the rules changed:** both know a ball under 1 m won't bounce, so they wait for 1 m before throwing at a thief; Coarse waits for 13 instead of 9; Steady waits for 1.45 m. The tiny plan sees splats coming too.
**Without those bot changes the gates would read differently.** On the final rules (150 runs) the old Steady loses to its own vacuum plan on stages 3 and 5 (35 to 47%, 37 to 47%) and ties on 4, so "aiming beats not thinking" passes only for a player who has learned the 1 m rule. The old Coarse still wins 72, 39, 30, 39, 32 and 49%, inside every range.
Before the thresholds changed, a stage 1 quota of 430 already gave 72% and 33% (74% and 34% on other seeds).
**Bounces:** 82-95% of Coarse's satisfying throws hit somebody after a bounce. Aimed with a 10 degree error, a 1.2 m ball banks three or more out of a chosen group of five every time (150 tries), against 57% in a random direction. That test is easy: the ball is big and the globe is small. With nothing in the way a ball makes 1.6, 2.0 or 2.4 clean bounces (1, 1.4 and 1.85 m).
**Catching isn't a loophole:** a plan that only throws at the glass and catches its own ball wins 42, 17, 17, 20, 21 and 4%.

## Feel against the toy
Rolling speed, throwing speed and turning are the toy's exact numbers. The glass now gives back 85% like the toy's walls (it was 62%). Balls under 1 m no longer bounce, which they did in the toy.
The biggest ball is 1.85 m against 2.25 m.

## Trailer
`?demo` is an unedited bot run of stage 2 (seed 35), joined 48 s in. `tools/find-demo.ts` picked it, so it's a highlight. Rerun it if any rule changes.

## Final review (after the bots above; rules and numbers in the simulation were not touched)
- Fixed: walkers seen edge-on, a dead sound button on menus, a win lost if you closed the page within a second, brass and numbers drawn over the trailer's title, numbers on top of each other, letters used as the manager's health, "0 of 440" without saying of what.
- Text: hints fit on one line and say what to do. Two jokes that could be read as being about people were cut.
- `rough` checks the ways a real thumb breaks things: mashing, two fingers, turning the phone, ten restarts.

## Weakest parts
- A steady plan of "always throw at 1.1 to 1.3 m" is only a few points behind varied play on stages 1 and 2. On stage 1 it is level.
- Six first-time wins take about 7 minutes. The 10-15 minutes needs losses or replays.
- "Cornered, blasting your way out" is weak: nothing chases you.
- In a crowd, bodies, arrows and pudding rings overlap. A full ball hides what's behind it.
- Balls under 1 m no longer bounce, which someone who liked the toy may miss.
- The last stage takes about 40 s, under the 1-2 minutes in the brief.
- The horde always half faces the camera, so the ones at the bottom walk to the tree backwards. Turned properly they were edge-on and unreadable.
- Turned sideways, a phone gets a narrow portrait strip in the middle. It works, but it isn't designed for it.

## Not verified
- No person has played this version. Feel, fun, jokes and sound were never judged: nobody here can touch or hear it.
- iPhone speed, touch feel, safe areas and audio. Saving to a real Claude account.
