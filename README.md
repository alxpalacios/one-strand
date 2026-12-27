# One strand

A knitted scarf made of a single strand of yarn, 20 metres long, pulled apart from its loose end. It looks filmed. It's a simulation, made with Claude Code.

[![The film: a scarf unravels into a pile of yarn](media/film.webp)](https://x.com/alxpalaciosg/status/2135529262782579078)

[Watch the film](media/one_strand.mp4) · [the post on X](https://x.com/alxpalaciosg/status/2135529262782579078)

## How it was done

Claude Opus 5.6 wrote all of it in Claude Code: one HTML file, no libraries.

1. **The yarn** is a chain of 6,316 points that bends, twists and rubs against itself. Nothing in the code says which loop opens next.
2. **The scarf** starts as a generated knitting pattern, hung on a needle and left to settle.
3. **The pull** comes from an unseen hand below. The loops open because the yarn is pulled, one after another.
4. **The wool** is drawn over that strand: fibres, fuzz, colour and light.
5. **The film** is 615 pictures, each the average of 256 renders. It doesn't run in real time.

It began as a small swatch of plain tubes, to see if the yarn would hold at all.

![Four stages: a small swatch, the first full-size version, a test of the wool, the finished film](media/stages.jpg)

More: [how it was built](docs/HOW_IT_WAS_BUILT.md) · [the brief](docs/BRIEF.md) · [making the film](docs/MAKING_THE_FILM.md)

## Does it hold up?

- Left alone for 60 seconds, all 270 loops stay in place.
- With contact between the yarn switched off, the scarf falls apart within a second.
- Yarn never passes through yarn. A second program checked the whole pull: 1.2 billion distances, no crossing.

## Try it

Download [`index.html`](index.html) and open it in a browser. It shows the simulation without the wool, slower than real time. Add `?cam=wide` to the address to stand back, or `?contact=0` to watch it fall apart.

To run the checks you need [Node](https://nodejs.org) 22 or newer:

```
node checks/all.mjs try      # a quick look
node checks/all.mjs          # everything, slow
```

## License

[MIT](LICENSE)
