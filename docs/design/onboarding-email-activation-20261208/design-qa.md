# Email activation invitation rollout · 2026-12-08

final result: passed

## Target and accepted screenshots

User-selected reference: [Original B](reference-b.jpg). Implementation: [Email activation](email-activation-mobile.jpg).
Both are 390 × 844 CSS/pixel screenshots at 1:1 density, guest state and the same preview address, after entrance completion.
Both were opened together in the same comparison input. Entire text, buttons and caption are legible at this scale; no magnified crops were needed.

## Fidelity surfaces

- Fonts: same Courier Prime, approximately 32px bold headline, 16px body/actions, 12px caption/address. No smaller type introduced.
- Geometry: same photograph, center/top cover crop, badge focal origin, header positions, automatic footer placement and horizontal email row. Main action measured x=20, y=661.20, 350 × 52px; compact right action x=248, y=740.60, 122 × 48px. These align with the provided reference.
- Palette: original deep blue, orange and off-white tokens; no new visual effects.
- Assets: original `invitation-scene-20261120.png`, unchanged. No replacement imagery or reconstructed logo. Previous preview-only desktop recrop and stacked footer are absent.
- Copy: title and activation instructions changed intentionally; main action is Open Gmail/provider, the existing small right action is Explore. The caption remains Activation email sent to. The unknown-provider fallback preserves manual email activation and exploration without inventing a mailbox destination.

## Behavior and scope

- Production fresh and restored pending-email screens both default to the email invitation, including a previously enrolled B browser; no direct briefing CTA remains in production onboarding.
- Change clears the pending address and returns to the form. The dev preview edits local state only and sends no email.
- Mailbox links retain the existing provider lookup. Explore preserves the existing Dashboard navigation and pending address behavior.
- B remains available only as a historical dev reference; the dev route is unavailable in production.
- Original silent reveal and the original reduced-motion/image-error/timeout fallbacks are retained. No background music is added.
- Browser review covered 390 × 844, narrow/short 320 × 640 (no horizontal overflow) and desktop 1280 × 900. Responsive photo cropping follows the original B implementation, as explicitly requested.
- No new client render exception was observed. The minimal local environment can log its absent telemetry token and cannot load all adjacent Dashboard server data; no live signup or activation was submitted for QA.

## Retirement and data integrity

PostHog experiment 615350 is stopped at `2026-12-07T22:35:14.767411Z` (Beijing December8 06:35:14); its linked flag is inactive. Conclusion is inconclusive, a product decision rather than proof of a control purchase win.
Historical 50/50 definitions, experiment data and stored device assignments are preserved. New successful submissions omit this retired experiment's exposure metadata and do not wait for or evaluate its flag. A hard enrollment guard also prevents a cached variant from enrolling through legacy helpers.

## Validation

- `npm run design:check`: passed.
- `npx tsc --noEmit`: passed.
- `npm run lint`: passed, existing warnings only.
- `npm test`: passed, including cached-variant retirement and historical-assignment restoration cases.
- `npm run build`: passed using the repository CI's non-secret placeholder environment, without contacting production services for build configuration.
- `git diff --check`: passed.

No database migration, payment changes, auth changes or email sends. Production deployment and final endpoint verification are recorded separately in the rollout artifact.
