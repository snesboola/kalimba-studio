# Kalimba Studio

Learn the kalimba with falling notes that listen to your real instrument.

Notes fall onto a drawing of a 17-key kalimba. The app listens through the microphone and
works out which tine you plucked, even while earlier notes are still ringing. In **guided
mode** the song waits until you play the right note and tells you what to fix ("You played D,
but the target is E."). In **free-flow mode** the song keeps time and gives you a score at the
end. There is also a tuner with tuning-hammer advice.

**Try it:** https://snesboola.github.io/kalimba-studio/ (works on a phone too; add it to your
home screen to use it like an app).

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
```

The microphone needs a secure page: `localhost` works, and so does any `https` address.

## Deploy

Every push to `main` runs `.github/workflows/pages.yml`: tests, types and lint, then a static
export (`PAGES_BASE_PATH=/kalimba-studio npx next build` writes it to `out/`) that is
published to GitHub Pages. Repository Settings → Pages → Source must be "GitHub Actions".

## Scripts

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests (music, audio detection, practice engine, tuner) |
| `npm run typecheck` | TypeScript |
| `npm run lint` | ESLint |
| `npm run build` | Production build |
| `npm run analyze -- file.wav --expect "1 3 5"` | Runs the app's note detection over a recording and scores it |
| `npm run demo-wav -- out.wav` | Writes a synthetic kalimba recording to try `analyze` on |
| `npm run icons` | Redraws the app icons |

## How it is built

Next.js, React, TypeScript and Tailwind, installable as a PWA. Songs and settings are kept on
the device for now. The audio engine (`src/lib/audio`) and the practice engine
(`src/lib/practice`) are plain TypeScript with no browser APIs, so they are unit tested and
reused by the WAV analyser. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design,
the detection approach and the risks.

## Tab format

```
1 1 5 5 | 6 6 5 - | 4 4 3 3 | 2 2 1 -
```

Numbers 1–7 are scale degrees (1 = middle C). `°` is an octave up, `,` an octave down. Each
note is a beat, `_` halves it, `-` holds the last note a beat (`-_` half a beat), `(1 3 5)` is a
chord and `0` a rest. Letter names like `C4` or `F#5` work too.

## Roadmap

1. Core practice engine (done)
2. Tuner (done)
3. Sheet music to kalimba tabs
4. Pinterest import (permitted access only)
5. Accounts, cloud library and progress
