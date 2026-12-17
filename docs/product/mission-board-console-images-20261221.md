# Mission Board Console imagery · 2026-12-21

Prepared December 17 in isolated /private/tmp/putopia-mission-images-20261221, branch codex/mission-images-20261221, from latest origin/main `3ef4413cff88938b092ea0e3e4085c2ab5dbab8e`. No existing target-edition PR found. Source workspace's 186 existing changed entries preserved. Draft PR for human review and merge; no automatic publication.

## Edition and selection

Resolved with getPublicMissionEdition at 2026-12-21T00:00:00+08:00; startsAt 2026-12-20T16:00:00.000Z. Existing task copy was not changed.

| Mission | Frequency | Image usefulness |
| --- | --- | --- |
| REC-130 | 112.6 | Twin inland-facing lighthouses are a useful landmark, but a still cannot establish loss/recovery. Text suffices this edition. |
| CNT-086 | 107.2 (public 107.1–107.3) | Selected: ridge silhouette and persistent lights locate the observation target. Image does not establish walking or deliberate signalling. |
| OBS-215 | 90.8 | Could show street-like geometry, but a still risks resolving an uncertain map match. Retained text alone. |
| OBS-216 | 92.4 | Selected: line of faint shapes relative to low opening supports a first search, without identifying inhabitants or location. |

Original fictional commissions supply screen concepts; no live Intel, real photography or actual observed world is claimed. Built-in ImageGen used; no Feed authoring or publication. Existing approved night/color-negative mode from November 16 is retained; printed-card discussion did not approve replacing production style.

## Context and preflight

Read current AGENTS.md, device README, image-generation-spec.zh.md, console-operations.zh.md, November 16 image policy, design-system.md and C24, Mission Board source and action/UI consumers, and installed Next.js CSS guide before the data-only source edit. No permission or gameplay implementation changes.

| Context file | SHA-256 |
| --- | --- |
| AGENTS.md | 1596bd00264c8e6f3fde2b7c66f2ff16b4b137d49f3093c44afe4fc93830c469 |
| docs/device-reference/README.md | 70a4182192a1ebff4dc6ecb81f66425dc679106c566c31f5916d25e550f98bf2 |
| docs/device-reference/image-generation-spec.zh.md | 50082a184d72158f45ae1c333be6ed57fa726b410316b72c71458495db4128cf |
| docs/device-reference/console-operations.zh.md | c8bb3fbd8211f3fb34375869173c53bc0dc7044189bdb11225df34481cc4a458 |
| docs/product/mission-board-console-images-20261116.md | 47f785ffaa3ce240ad1f12a9f28dcfb1f81b3ced24e997e3bee1c3d155f23dd4 |
| src/lib/mission-board.ts (after exact media entries) | 3631811637e56ce07275e306b3e05806cdd2e6d7ec399086a1a30db90995c32b |

prepare_references.py --right-screen passed. All six images below were viewed in this run. Each generation call received original views 1–3, UI master 4 and corresponding scene 5. Three original views include renders and are geometry references, not claimed real photographs.

| Input | SHA-256 |
| --- | --- |
| docs/device-reference/originals/01-latest-front-left.jpg | c27c42f381ee84641ca2579feba1f410a1aba47a27c389624ac2349dc0a1bbab |
| docs/device-reference/originals/02-front-right-render.jpg | 20a0fdd91188bd2d72b7c438623bc339b3ebac5c993ea4d619fccfca28e0f33b |
| docs/device-reference/originals/03-rear-render.jpg | 7f164e5154bd2b4182341d1eac796e7d30ccd89ce4127d05918038356093f082 |
| docs/device-reference/ui-reference/right-screen-optic-master.png | b962971a10a96ac4a879497cf21cefef6ac5c4068fa0747ea7cca7185d9f4f65 |
| public/assets/mission-board/cnt-076-console-film-soft.webp (CNT scene) | 36b7f028341213a0572aaee23f1c561a77fbadf91642787e9c971231b84c9355 |
| public/assets/mission-board/obs-205-console-film-soft.webp (OBS scene) | 79c7c67900a2e0f6c6855033162e0d78831fd9384a806fcfed3e5fe6006f98bf |

## Outputs and review

Sources in /Users/will/.codex/generated_images/01a1d16a-a1a9-7b02-847e-3c787ef1879a/. Both PNGs 1448×1086; Sharp resized to 1080×810 WebP quality 84. No subsequent retouching; local crops used only for inspection.

| Mission | Source PNG | Project asset and SHA-256 |
| --- | --- | --- |
| CNT-086 | exec-d4295b8b-3068-4812-94ac-a7d887a3915e.png | public/assets/mission-board/cnt-086-console.webp · 03c4ccd1aac56e3ffd693ffa84d6050a61695e041a9ea412c0b3e25086bd0579 |
| OBS-216 | exec-282e2b01-f996-4acd-ae68-310e9688e7fc.png | public/assets/mission-board/obs-216-console.webp · 122c7e847e42076356c4b7842d7ac643a716ab4fe3470fc8f80d86df5a50ecbc |

Viewed whole images and original-size central/UI crops. Both retain thin orange plate, receding wedge, silver frame, wide lower lip, exact three-display layout, ridged dial and orange crosspiece. Lamp direction, glass reflections and bench contact plausible; no floating/merged parts, fake signage or caption. Current left readings are exactly 107.2 and 92.4 without units. OPTIC ring, green charge dots and clock follow master. Key visible hardware contours are not hidden by blur. Visual review is not CAD certification.

CNT: lower-left camera position; warm point lights distinguishable along low ridge over water, with naturally reflected bench lamp near upper glass. No resolved anatomy or inhabitants and no implication that a still proves movement or response.
OBS: closer high-right viewpoint; faint row and low dark hatch-like region with pale spot remain visible. Signal weaker than CNT, with location and identities unresolved. No claim of motion established by still.

Both accepted as concept attachments pending human review. No unresolved major visual defect identified.

## Verification

Production build served at loopback 127.0.0.1:4328, Date.now fixed to December 21, in-memory service fixture at 127.0.0.1:4319 and synthetic local bound-Voyager cookie. No real credentials, production DB, acceptance writes or authorization changes; external browser network blocked. Both direct /console?mission=ID returned 200; full Briefing text and corresponding images loaded.

390×844 screenshots viewed at output/console-imagery/2026-12-21/{CNT-086,OBS-216}-390.png and matching -390-bottom.png (ignored local artifacts). Dialog width and scrollWidth 342px; photo 294px wide, intrinsic attribute 1080. No figcaptions. Body scrolls independently to complete instructions; Accept mission remains fixed, bottom 735.6px before/after scrolling. Esc closes each; no browser page errors. Accept never clicked.

Checks passed: design:check; lint 0 errors / 27 existing warnings; 142 Vitest files / 1294 tests; production webpack build; tsc --noEmit; git diff --check. Only two weeklyMedia entries, two new images and provenance record changed. No migrations or production config updates.

Preview static assets can be viewed immediately. Dashboard selects future IDs from December 21 Shanghai time after merge; current-date preview retains current edition and existing membership gates.

## Complete prompts

### CNT-086

```text
Use case photorealistic-natural. Single landscape 4:3 concept reference for a fictional Console mission, photograph only no captions/border/overlays. Inputs1-3 authoritative hardware geometry, input4 right OPTIC UI master, input5 approved night bench scene and subdued color-negative camera feel. Preserve exact shallow receding wedge, thin orange plate on sloping top NOT a thick block, silver frame, cream inset face, wide front lower lip, central round glass with thin blue rim, two integrated vertical capsule screens, ridged silver side knobs and orange crosspieces. Right screen green charge dots, OPTIC ring and small clock follow input4. Faithful material, contact with wooden support, natural low-light warmth from existing lamp. Handheld feeling through plausible perspective and available light only, fine uneven film grain and gentle optical softness, muted colors. Avoid staged glossy product lighting, HDR, digital sharpening, artificial dirt or scratches, manufactured blur hiding hardware errors. No new labels, objects or controls. Scene: Kyoto bench at night. Camera low front LEFT, slightly back, off-center body fully in frame, bench leading right, like a quiet incidental observation. Left capsule digits EXACT 107.2 with NO physical unit. Central glass only: very soft unresolved broad dark ridge-like gigantic creature shape just above dark water, a handful of tiny warm lights distributed along its long uneven back and faint reflections below. Shape can be mistaken for a ridge, anatomy indeterminate; no detailed face, teeth, buildings, inhabitants, or action. Not a fantasy painting or clean diorama. Lights still distinguishable at 294px image width. This single reference frame does not demonstrate movement or deliberate communication. Center lower resolution and contrast than capsules, photographed through real glass with physically credible spill and reflections. Replace input5 bridge with ridge-and-lights clue; keep original workshop and housing.
```

### OBS-216

```text
Use case photorealistic-natural. Single landscape 4:3 concept reference for a fictional Console mission, photograph only no captions/border/overlays. Inputs1-3 authoritative hardware geometry, input4 right OPTIC UI master, input5 approved night bench scene and subdued color-negative camera feel. Preserve exact shallow receding wedge, thin orange plate on sloping top NOT a thick block, silver frame, cream inset face, wide front lower lip, central round glass with thin blue rim, two integrated vertical capsule screens, ridged silver side knobs and orange crosspieces. Right screen green charge dots, OPTIC ring and small clock follow input4. Faithful material, contact with wooden support, natural low-light warmth from existing lamp. Handheld feeling through plausible perspective and available light only, fine uneven film grain and gentle optical softness, muted colors. Avoid staged glossy product lighting, HDR, digital sharpening, artificial dirt or scratches, manufactured blur hiding hardware errors. No new labels, objects or controls. Scene: same approved plain wooden night workbench, camera closer HIGH FRONT RIGHT from bench corner, modest downward view, slight natural asymmetry; whole front and right-side ridged control visible. Left capsule digits EXACT 92.4 with NO physical unit. Inside central glass only: a very faint hazy low horizontal dark hatch/opening, a loose line of three or four indistinct vertical silhouettes before it, a small pale smudge at opening. No recognizable species, faces, architecture, signage, institutional setting or identifying object. Signal substantially weaker/softer than CNT, low contrast enough to leave type of place unresolved; hatch and line relation just apparent. Still frame does not prove pale shape moving through hatch. Outside glass retain housing contours and side-screen UI, do not blur away their accuracy. Replace input5's old window signal with these unresolved shapes.
```

