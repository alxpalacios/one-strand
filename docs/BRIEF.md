# One strand: a scarf that unravels

> What Claude Code was asked to build, lightly edited. Two things turned out differently: the simulation is too heavy for a live page, so
> there is a film, and the first swatch held without friction too.

The file is the contract: if something in it turns out to be impossible, say so in your report. Don't quietly do something easier.

## What we are making

A short video for X, and the live page it is recorded from. A knitted scarf, made of one long strand of yarn. Someone
pulls the loose end and it comes apart loop by loop until only a pile of crinkled yarn is left.

The post will say that Claude Opus 5.6 wrote the whole simulation, that no physics library was used, and that the scarf
is one strand held together by nothing but its own loops and friction. Every word of that has to be true.

The bar is very high. A weak result goes in the bin, however much work it took. A stranger scrolling with the
sound off should think it is filmed, then realise it can't be. "Good for a web demo" is a fail.

## Rules that never bend

1. **One strand.** The yarn is one ordered chain of points from one end to the other. Only neighbours along the strand
   are connected. No joints, springs, pins or hidden links between loops.
2. **Only contact and friction hold it together.** Contact pushes yarn apart; it never pulls yarn together. If the scarf
   hangs from or rests on something, that object also acts through contact and friction. The hand that pulls may hold
   the last few centimetres of the loose end.
3. **Nothing about the unravelling is written in advance.** No code decides which loop opens, when, or in what order. No
   loop indices in the solver, no keyframes, no swapping of a knitted mesh for a loose one.
4. **No libraries, no assets, one file.** Everything in `build/index.html`: solver, renderer, maths, noise. No CDN, no
   images, no fonts, no network. Don't copy a solver or shader from the web; write it.
5. **A settled starting state may be stored in the file** if it was produced by your own solver from a knitted pattern
   you generated. Say so in the report, and keep the script that made it in `build/tools/`.
6. **Honest notes.** Keep a running `LOG.md`: each approach tried, what went wrong, what you changed. Failures are part of
   the story, so never tidy them away.

## The film (about 20 seconds)

1. Opens in close-up with the end already being pulled: loops popping free one after another, each tugging its
   neighbours before it lets go. No title, no slow start.
2. The camera moves back in one unbroken move and shows the whole scarf shrinking, row by row.
3. It ends on the loose pile of yarn, still crinkled from the loops it used to be, all one piece.

You decide the staging: lying on a table, hanging from a wooden needle, something better. Pick what makes the physics
easiest to read. The camera work is yours too. Don't show a hand unless it would pass for a real one; pulling the end
out of frame is fine. No text, HUD, logo or cursor in the film.

**Look.** Real yarn: visible twisted plies, soft stray fibres catching the light, small irregularities, loops that press
into each other and cast shadows on each other. A considered set with one clear light and a real surface, not an empty
grey void. The strand may be dyed so its colour changes along its length, which helps the eye see it is one strand.
Crinkled yarn that was knitted keeps its bends after it is pulled out; straight spaghetti is wrong.

## What a weak version looks like (all of these are fails)

- Yarn passing through yarn, even once, even for one frame.
- The scarf sagging open, exploding, jittering or creeping while nobody touches it.
- Loops vanishing or popping in a rhythm that looks animated.
- Rubber: a strand that stretches visibly.
- Plastic tubes instead of wool.

## How it is checked

The page exposes `window.checks()`, which returns plain numbers measured from the live simulation:
strand pieces, points, rest length, current length, largest stretch, smallest distance between two parts of the strand
that are not neighbours (as a share of yarn thickness, lowest value since the start), largest movement in one solver
step (same unit), loops still in place, and simulated seconds.

| Check | Pass |
|---|---|
| Hold | 60 simulated seconds untouched: no loop opens, and after settling nothing drifts more than one yarn thickness |
| No pass-through | Over a full unravel, the smallest distance and the largest step together show that no strand could have crossed another |
| Length | Same strand length before and after, within 1%. Never more than 3% stretch anywhere at any time |
| Nothing hidden | With contact switched off (`?contact=0`), the same scarf falls apart. If it holds, something else is holding it |
| Real end | Pulling the other end, where the knitting began, must give whatever your physics gives. Report what happens; don't special-case it |

The reviewer will run these again and will also read the solver, so report real numbers, including the bad ones.

## Technical frame

- The recorder opens the page, then calls `window.seek(t)` with `t` rising frame by frame and takes a screenshot of each. So: fixed solver
  steps from `t = 0`, the same `t` always gives the same frame, seeded randomness only, and a jump back restarts from 0. Frames may take as
  long as they need when recording.
- Live page: someone can grab the loose end, or any part of the yarn, and pull. At least 30 fps at 1280x720. A
  smaller scarf for live use is fine if it is the same solver, and you say so.
- Judge your work by looking at it: take screenshots, open them, compare them with what real knitting looks like, and fix
  what you see before reporting.

## Stages. Stop after each one and report

**Stage 1: does the yarn hold?** A small swatch, at least 8 loops wide and 8 rows high. Plain rendering is fine (shaded
tubes). All five checks run, plus a short clip of the swatch being pulled apart in `video/`. This decides whether the
idea lives.
*Stop rule:* if three genuinely different approaches to contact and friction can't pass Hold and No pass-through, stop
and report what beat you. That is a useful result.

**Stage 2: the scarf and the look.** The largest size that still passes every check; aim for 20 loops by 30 rows, and
14 by 20 is the least that reads as a scarf. Final materials, light and set. Deliver three stills at 1920x1080 in
`stills/`: the opening close-up, the middle of the pull, the pile at the end.

**Stage 3: the film and the live page.** The recorded 20 seconds and the page to play with. The framing should also work
at 1080x1350.

Don't start a stage before the reviewer has accepted the one before it.

## Working rules

- No commits, no pushes, nothing published or uploaded, no paid services.
- Do the work in this session, without subagents or web research, so the effort can be measured fairly.
- Keep each version you report as `build/versions/stage<N>-<n>.html`. Stop any server or browser you started.

## Report

Write `REPORT_STAGE<N>.md`: what works, the checks table with measured numbers, approaches tried, what you did **not**
verify, what still looks wrong to you, lines of code, and what you'd do next. Your final message is a short summary that
points to it. Say the weak parts first; they will be found anyway.
