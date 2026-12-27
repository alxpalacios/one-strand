# Making the film

Run everything from the top folder. You need [Node](https://nodejs.org) 22 or newer. Steps 4 and 5 also need `npm install`, `npx playwright install chromium`, and Python with ffmpeg on the path (or `pip install imageio-ffmpeg`).

**1. Settle the scarf.** A generated knitting pattern is thickened lying flat, hung on the needle, and left to rest. The result is stored in `src/state.json`, so you can skip this step. Doing it again gave exactly the same scarf.

```
node scripts/make_state.mjs work/state.json "{}" "{\"cols\":10,\"rows\":28,\"side\":0,\"ground\":-250,\"uneven\":0.04}"
```

**2. Put the page together.** Everything in `src/` goes into one file. With the stored scarf, the result is the `index.html` in this repo, byte for byte.

```
node scripts/pack.mjs src/state.json index.html
```

**3. Solve the pull once.** Stores where the strand is at three moments of every picture. About 220 MB for the whole film.

```
node scripts/solve.mjs index.html work/motion 615
```

**4. Make the pictures.** This one is slow: 256 renders for each. It stops by itself every so often, and you can stop it whenever you like. Give the same command again and it goes on where it was.

```
node scripts/render.mjs index.html work/motion work/tall 0 614 "{\"w\":1080,\"h\":1350,\"n\":256}"
```

For a quick look, make every 30th picture small, with fewer renders:

```
node scripts/render.mjs index.html work/motion work/draft 0 614 "{\"w\":432,\"h\":540,\"n\":32,\"every\":30}"
```

**5. Turn them into a video.**

```
python scripts/encode.py work/tall work/one_strand.mp4 30
```

## Checking it

| | |
|---|---|
| `node checks/verify.mjs 22.05 pull=last` | The second program, over the whole pull. Set `MOTION=work/motion` to compare it with the stored motion too |
| `node checks/all.mjs` | Holding, letting go, the other end, no contact, and six varied pulls |
| `node checks/force.mjs` | The bending force against a numerical calculation |
| `node checks/in_browser.mjs same` | The same moment gives the same picture, however you get there |
| `node checks/camera.mjs src/state.json work/motion` | Is there yarn in every picture? |

A new solve on another computer can differ in the last digit, and after a while that shows in where a loop falls. Your film may not be exactly this one. The checks should hold all the same.
