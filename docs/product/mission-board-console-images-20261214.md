# Mission Board Console imagery · 2026-12-14

Prepared December 10 from origin/main `f36044908e5c447ce41da125c4bea0e5535f0fcf` in isolated `/private/tmp/putopia-mission-images-20261214`, branch `codex/mission-images-20261214`. No existing December 14 PR found. Source workspace's 173 existing changed entries preserved. Draft PR only, human review/merge required.

## Selection

Resolved getPublicMissionEdition at 2026-12-14T00:00:00+08:00; startsAt is 2026-12-13T16:00:00.000Z.

| ID | Frequency | Image decision |
| --- | --- | --- |
| REC-128 | 122.7 | Selected: unusual rail endpoint and landing give a landmark to compare. Exact step count remains uncertain. |
| CNT-084 | 95.7 (public 95.6–95.8) | A still could show boat/island but not flag timing or deliberate gesture; text sufficient this week. |
| OBS-213 | 110.6 | Selected: faint floating shapes and reflections illustrate the signal without resolving river/canal/flooded street. |
| CNT-085 | 94.1 (public 94.0–94.2) | A still cannot establish a ferry answering a lamp; avoid implying a confirmed exchange. |

Original fictional commission illustrations, built-in ImageGen, not actual camera captures or actual observations. No live Intel source, Feed publication or data changes. Existing approved night/color-negative treatment retained; discussion of printed-card texture did not approve a production replacement.

## References

Read current AGENTS.md, device README and image-generation-spec.zh.md, console-operations.zh.md, design-system.md, C24, mission-board-console-images-20261116.md, Mission Board source/tests and installed Next.js CSS guide. Reference preflight with --right-screen passed. Viewed all six inputs in this run. EVERY generation attached three original structure images, OPTIC master and matching approved scene.

| Source | SHA-256 |
| --- | --- |
| docs/device-reference/originals/01-latest-front-left.jpg | c27c42f381ee84641ca2579feba1f410a1aba47a27c389624ac2349dc0a1bbab |
| docs/device-reference/originals/02-front-right-render.jpg | 20a0fdd91188bd2d72b7c438623bc339b3ebac5c993ea4d619fccfca28e0f33b |
| docs/device-reference/originals/03-rear-render.jpg | 7f164e5154bd2b4182341d1eac796e7d30ccd89ce4127d05918038356093f082 |
| docs/device-reference/ui-reference/right-screen-optic-master.png | b962971a10a96ac4a879497cf21cefef6ac5c4068fa0747ea7cca7185d9f4f65 |
| public/assets/mission-board/cnt-076-console-film-soft.webp (REC scene) | 36b7f028341213a0572aaee23f1c561a77fbadf91642787e9c971231b84c9355 |
| public/assets/mission-board/obs-205-console-film-soft.webp (OBS scene) | 79c7c67900a2e0f6c6855033162e0d78831fd9384a806fcfed3e5fe6006f98bf |

## Outputs and review

Source PNGs retained in /Users/will/.codex/generated_images/01a1d16a-a1a9-7b02-847e-3c787ef1879a/. Both 1448×1086, resized with Sharp to 1080×810 WebP quality 84, no post-generation retouch.

| ID | Source PNG | Asset and SHA-256 |
| --- | --- | --- |
| REC-128 | exec-5e22965e-d6de-419e-a55e-f642d951c91e.png | public/assets/mission-board/rec-128-console.webp · 0930a43b69bd88bf91c6fa9fab284912f41a3d3fabf8d4b045789e693a57cd8f |
| OBS-213 | exec-7a835779-3d3a-4295-a5a2-6fea189e2226.png | public/assets/mission-board/obs-213-console.webp · fd441d9ce60003af74931c8c8f660a42a895fd0bc512a27bd0c6b2b94b2883b5 |

Viewed entire source images and visible hardware details against originals: thin orange top plate, receding wedge, silver frame, broad lower lip, three-screen proportions, dial ridges and orange crosspieces. REC low left-front; OBS closer higher right-front. Wood contact, warm lamp direction and reflections plausible; no merged controls, floating geometry, captions, borders or signage. Correct left digits 122.7 and 110.6 without units; OPTIC, green charge dots and clock follow master. Visual concept review does not certify CAD precision.

REC rail ends near landing, with softness leaving exact one-step comparison for exploration. OBS diffuse forms and water-like reflections visible; banks/settings unresolved and movement not asserted by still. Accepted as concept attachments pending human review.

## Verification

Local production build at 127.0.0.1:4328, clock fixed to upcoming Monday, loopback-only in-memory service fixture at 4319. Synthetic bound-Voyager cookie only locally; no production credentials, DB or acceptance writes. Browser external network blocked. Both /console?mission=ID routes returned 200. Complete Briefing text and matching image loaded. At 390×844, dialog width/scrollWidth both 342px, photo 294px wide, intrinsic attribute 1080, no captions. Fixed Accept mission button bottom 735.6px and body scroll independently through instructions; Esc closes both. No browser page errors. Accept never clicked.

Viewed screenshots output/console-imagery/2026-12-14/{REC-128,OBS-213}-390.png and matching -390-bottom.png locally (ignored). Mobile images preserve identifiable stair landmark versus ambiguous water signal.

Pre-push checks passed: design:check; lint 0 errors, 26 existing warnings; 139 test files / 1262 tests; production webpack build; tsc --noEmit; git diff --check. Only two exact weeklyMedia entries, new assets and this record change. No migrations or production configuration changes.

Current-date preview does not yet select this future edition. Static images viewable immediately; Dashboard selects these IDs from December 14 Shanghai time after merge. Membership gates unchanged.

## Complete prompts

### REC-128

```text
Use case: photorealistic-natural. One landscape 4:3 concept illustration for a fictional Mission Board commission, no claim of actual observation. Inputs 1-3 fix exact hardware; input4 is authoritative right OPTIC UI; input5 supplies the approved quiet night workshop and camera feel, not its world content. Keep receding wedge body, thin orange top plate (not a block), cream inset front, silver frame and broad lower front lip, central circular glass with thin blue rim, two vertical capsule screens, ridged silver side controls and orange crosspieces. Right capsule has green charge dots, OPTIC circular diagram and small clock per input4. No new controls or overlays. Night available warm bench light, natural perspective, matte metal and real wood contact shadows, candid handheld framing with mild optical softness, fine color-negative grain, gently muted colors, restrained exposure, no glossy CGI, no artificial scratches, no border or captions, no HDR or decorative static. Side readouts remain distinct from weaker central signal. Camera: lower left-front, just above bench level, standing slightly back from device; retain full body in frame with bench leading right. Left capsule digits EXACTLY 122.7, no physical unit. Inside central round glass only: an old iron stairwell rising obliquely to a small landing, several softly discernible steps; the iron handrail visibly terminates ONE step below the landing, leaving a short gap. This is a weak recovered signal, low contrast and low detail but rail endpoint and landing still identifiable; no resolved building history, people or explanatory labels. Show enough to compare the unusual broken-off rail, no sharpened miniature scene. Outside screen workshop stays plain and dark.
```

### OBS-213

```text
Use case: photorealistic-natural. One landscape 4:3 concept illustration for a fictional Mission Board commission, no claim of actual observation. Inputs 1-3 fix exact hardware; input4 is authoritative right OPTIC UI; input5 supplies the approved quiet night workshop and camera feel, not its world content. Keep receding wedge body, thin orange top plate (not a block), cream inset front, silver frame and broad lower front lip, central circular glass with thin blue rim, two vertical capsule screens, ridged silver side controls and orange crosspieces. Right capsule has green charge dots, OPTIC circular diagram and small clock per input4. No new controls or overlays. Night available warm bench light, natural perspective, matte metal and real wood contact shadows, candid handheld framing with mild optical softness, fine color-negative grain, gently muted colors, restrained exposure, no glossy CGI, no artificial scratches, no border or captions, no HDR or decorative static. Side readouts remain distinct from weaker central signal. Camera: higher right-front, leaning slightly over bench corner, modest natural tilt and closer than REC view, whole front and right dial retained, match input5's angle. Left capsule digits EXACTLY 110.6, no physical unit. Inside central round glass only: a very weak, unresolved dark water-like strip with two or three indistinct pale shapes apparently adrift and soft broken reflected streaks. Channel edges almost dissolve into haze; do NOT resolve banks, buildings, road markings, recognizable boats or a definitive river/canal/flooded street. Still-image cannot establish motion. Signal materially less clear than REC image; enough water-like reflections and drifting smudges to invite investigation, low contrast organically integrated behind glass. Natural shadows must still reveal correct housing geometry.
```

