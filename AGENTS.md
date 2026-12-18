<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Project identity

At the start of every project task and each automation run, read the current
[identity standard](IDENTITY.md) first, then the [project foundation](docs/project-foundation.zh.md).
Use the files themselves, even on retries or continuations. If either is
missing or conflicts with a draft, resolve it against the current main branch
before publishing or sending anything. Include this reading order in new
project automations, even when they run outside the repository.

The project and organization are **Multiverse Collective**. This identity
takes precedence over strategy, drafts, prior correspondence and automation
output. Never infer a rename from a spelling discrepancy. Require explicit
confirmation of the rename, exact spelling and scope before updating identity.

# Project direction and messaging

For user-facing copy, apply the foundation's communication guidance to
the actual question or audience. Read the relevant conversation and prior
commitments. Lead with the answer or a verified change that matters to the
reader. Separate what works today from intended experiences. Resolve support
issues before promotion. Use examples for tone only, never as approved copy.

Use the foundation's goals, audience and stage to guide priorities and claims across
Multiverse Collective, Multiverse Console and Multiverse Live. Keep Putopia
for code and repository references only. Lead with the experience in brand,
product and story copy. Do not foreground AI. Flag conflicts with older
materials. Keep proposals distinct from confirmed decisions and verify
product and delivery claims against the relevant primary sources.

When the user confirms a change of direction, update the foundation and its
review date in the same task, then align affected drafts. Preserve historical
records. This does not replace specialized runbooks or publication approvals.

For external communications, use **Multiverse Collective** as the organization
name. For Weile's Architect correspondence the two-line signature is `Weile`
then `Architect, Multiverse Collective`. Before sending, compare the final
rendered subject, sender, body, links and signature with the approved copy.
Apply only the requested edits. A changed reference document or another
task never authorizes a new signature. Resolve any conflict before sending.
Keep sent records intact and never reuse an old signature as a template.
For each of these messages, run `node scripts/check-identity.mjs --architect`
on the rendered text as specified in IDENTITY.md, including the footer.
Hold the affected action if the check fails. A check grants no permission.

For each Architect one-to-one draft, reply or revision, apply the foundation's
three questions before writing. Show the reviewer brief, sourced answers to
why this person, why now, and what their reply could change, outside the copy.
Defer unsupported proactive outreach. Answer support requests and honor prior
commitments directly, without inventing a question. Recheck against the latest
exchange before any authorized send.

# NPC Intel reactions and Feed authoring

Apply `docs/product/npc-creation-rules.zh.md` to all NPC comments, replies,
Feed posts and content maintenance, including manual and scheduled runs.

For every NPC reaction run, including a manual trial, review, retry, or future
scheduled run, read the current contents of all these files before selecting
participants or drafting text or images:

- `docs/game-design/00-overview/zh.md`
- `docs/game-design/08-multiverse-console/zh.md`
- `docs/device-reference/console-operations.zh.md`
- `docs/product/npc-personalities-intel-review.zh.md`
- `docs/product/npc-intel-runbook.zh.md`

Console operation definitions in `console-operations.zh.md` take precedence over
historical GDD descriptions. Use the GDD overview for fiction and roles, not as
the authority for current pricing or implementation status. Full character
sections take precedence over the overview table and old sample sentences.

Also read the live source Intel or human-authored Feed post, its visible
discussion, relevant character history, and recent posts. Record the required
context paths and hashes in the run record.
If a required file is missing, a relevant conflict cannot be resolved, or a
necessary fact is unavailable, leave the affected action as a draft or skip it.
Do not substitute a previous run's summary for the current files.

Evaluate participant relevance, novelty, and whether an image adds value on each
action; do not impose a cast size, image quota, random draw, or rotation. Follow
the runbook's media provenance and Console reference rules. A review request
authorizes proposed corrections and local images; publication scope must come
from the user's instruction for that run. Do not silently rewrite old posts,
attach new media, or enable a schedule while reviewing them.

NPC identity is disclosed by the existing interface/profile. Keep comment and
Feed bodies in character: do not append `[Fictional NPC]` or repetitive AI/image
production disclaimers. Preserve image provenance in internal run/media records.
NPC replies default to brief, natural wording (usually one or two sentences),
with no URLs unless the user explicitly requests links for that run. Mention a
page by name when useful; keep source links in internal records. Apply this to
manual replies and every daily run, preserving each character's own voice.
Keep source Intel IDs/URLs in internal run records rather than appending raw
`Intel: https://...` footers to every post. Do not create public maintenance
placeholder posts such as `Updated with the image: ...`.

# Design & UX

`docs/design-system.md` is the authoritative design spec (palette, type scale,
tokens, component conventions) — read it before touching UI. Three load-bearing
rules to keep front of mind:

- **Portrait-first is the default.** ~90% of users arrive on a phone in
  portrait, so portrait mobile is the primary design/build/verify target —
  widescreen/landscape is progressive enhancement, not the other way around.
  Lean on Tailwind's mobile-first model: base (unprefixed) classes = portrait
  phone, add `sm:`/`md:`/`lg:` only to *enhance* for wider screens. Verify at a
  narrow viewport (~390×844, ideally the branch preview on a real phone) before
  checking desktop. Full guidance in `docs/design-system.md` §3.
- **Type scale floor.** `--fs-caption` (12px) is the smallest permitted size;
  never hard-code a smaller inline `fontSize`. `design-tokens/min-font-size`
  flags it.
- **One visual language.** New UI uses only orange, deep-space blue, and
  off-white brand colors; Courier Prime; flat surfaces; and at most one clipped
  top-right corner on a prominent control or container. Do not add cyan, grey
  brand colors, gradients, glow/shadows, blur/glass, CRT effects, or decorative
  HUD elements. Run `npm run design:check` before requesting review.

- **Independent dialogs.** Phone and desktop use the shared `ArchiveSheet` as a
  centered Dialog, never a bottom sheet. Follow `docs/design/ui-components.md`
  C24; use its `footer` and `size` API instead of overriding the modal shell.
  Verify short, action, profile and long-content examples at `/ui-kit#shell-01`.

# Deployments & preview environments

`main` is the production trunk. Work happens on `feat/*` (human), `claude/*`
(Claude), or `codex/*` (Codex) branches, opened as a PR and **squash-merged**
into `main`. Delete the branch after merge — squash-merged branches still
report as "ahead" of `main` and look unmerged.

Every branch/PR gets its own **preview deployment** (Vercel/Netlify) — you do
not need to merge to `main` to see a change live. Production crons are defined
in `vercel.json`, so Vercel is the production host.

**Preview ≠ a safe sandbox.** Unless a preview-scoped env is configured, preview
deployments share **production** Supabase, MongoDB, and Stripe. Therefore:

- Treat any write from a preview (checkout, webhook, profile/role change,
  onboarding edits) as writing to **production data**.
- Never run destructive or bulk operations (`supabase db reset`, mass updates,
  test charges against live Stripe keys) from a preview or local session pointed
  at the shared env.
- Schema changes: add a new `supabase/schema_vN.sql` migration; never edit an
  existing versioned file. Note in the PR whether the migration has been applied
  to the production database.

# Verification harness

- `.claude/hooks/session-start.sh` runs `npm install` on web sessions so
  `node_modules/` (and the Next.js docs above) are available.
- `.codex/environments/environment.toml` runs `npm install` when the Codex
  desktop app creates a worktree, so fresh worktrees have the same dependencies.
- A PostToolUse hook auto-fixes edited TS/TSX and blocks on any remaining
  ESLint error.
- CI (`.github/workflows/ci.yml`) gates PRs on `tsc --noEmit`, `npm run lint`,
  `npm test`, and `next build`. The tree is lint-error-clean; the
  React-compiler correctness rules are enforced as **errors** (intentional
  exceptions carry inline `eslint-disable … -- reason` comments), and
  `design-tokens/min-font-size` (the 12px type-scale floor) is tracked as a
  warning — see `eslint.config.mjs`. The diff-aware `npm run design:check` gate
  rejects prohibited visual treatments in newly added UI lines without making
  legacy debt block unrelated work. Before pushing, run `npm run design:check`,
  `npx tsc --noEmit`, `npm run lint`, `npm test`, and `npm run build` locally.
- Tests run on **Vitest** (`*.test.ts` next to the code, `node` env — see
  `vitest.config.ts`). Keep them pure: no DOM, DB, network, or env. Previews
  share production services, so a test must never touch them.
