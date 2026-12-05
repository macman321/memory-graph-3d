# Contributing

Ideas, bug reports and pull requests are welcome.

```sh
npm install
npm run build     # writes dist/ and the skill's copies
npm test          # data model, layout, server route and Cloudflare Worker tests
npm run dev       # http://localhost:4173 on sample data
```

- **No real data in issues, screenshots or tests.** Use the sample data (`src/mock.js`); every item in it says "Sample".
- `dist/` is committed on purpose, so the file can be copied or loaded from a CDN without a build. Run
  `npm run build` before committing a change to `src/`.
- Keep the element framework-free and self-contained: one file, no runtime requests to other hosts.
- New controls must work by touch (44px targets), by keyboard, and under "reduce motion".
- `node scripts/shot-one.mjs out.png "?theme=dark&size=agents"` takes a headless screenshot of the running demo;
  `node scripts/record-demo.mjs` re-records the demo video (needs ffmpeg).

By contributing you agree your work is released under the MIT licence.
