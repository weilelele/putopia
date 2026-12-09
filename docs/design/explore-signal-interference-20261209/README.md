# Explore video temporal interference · 2026-12-09

User report: the deployed enlarged signal video lacked the electrical fluctuation visible in the approved `127.0.0.1:4319` forest prototype.

## Finding

The prototype and production both called the static `paintSignalStill(..., 'vote')` on each decoded frame. Its four break positions and offsets never changed. The historical prototype clips already contained temporal interference; current WorldLab video sources need not contain it. Live playback was verified at 320×320 with its media clock advancing. Matching only the static renderer parameters did not reproduce the moving treatment across source clips.

## Fix

`ExploreSignalVideo` now uses `paintSignalVideo`, sharing the existing centered 104×104 aperture and four light breaks. Video-only luminance grain varies by ±8/255; the four bands drift vertically by up to 3 sample pixels and shift horizontally by up to 3 sample pixels. Both use the media clock, at the existing maximum 12 draws/second. There is no global brightness pulse, color-channel separation, or UI effect. Static thumbnails retain the exact 32px / ±18 stable grain treatment and circular crop. Covers use the existing static treatment.

The MP4 profile, API, immutable cache keys and files, lazy loading, single selected video, reduced-motion default, background/offscreen pause, close disposal and voting logic are unchanged. The effect is applied after decoding, requiring no larger media download or re-encoding. Processing is limited to one 104×104 video canvas while playing; pausing freezes interference too.

## Evidence

- `comparison.mp4` / `comparison.png`: two 390px comparison panels, using the same frozen first frame from the public live The crossing sample `worldlab/vid_9dbb1c6d1e3c/video.mp4`. The synthetic clip uses lossless intra frames to exclude temporal codec quantization; it is only a renderer test, not a proposed production encode. The old renderer has 1 distinct frame, the new renderer 18, and thumbnails 1. Pause remains fixed, with no browser errors. See `verification.json`.
- `product-390.png`: actual `SignalVoteSheet` / `ExploreSignalVideo` at 390×844 with local fixture storage. Browser regression also covers 320/768/1440, 3 rounds × 4 choices, static thumbnails, manual pause/resume, reduced motion, retry, close, source security and unchanged request limits. No real votes or production data writes.
- Reproduce: `node scripts/verification/explore-signal-interference.mjs [local.mp4]`. Defaults to a repository sample. To inspect interactively, use `SERVE_ONLY=true` and open `http://127.0.0.1:4322`.
- Required local release gates: design guidance, TypeScript, lint, unit tests and production build. Release/CI and production status are tracked in the associated PR.

The original prototype and main workspace remain untouched.
