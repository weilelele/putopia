# Feed comment reply layout — 2026-12-09

Feed replies now follow the Intel discussion pattern: root comments newest first,
replies below their exact target in chronological order, with one visual indent.
Deeper replies keep their target label without narrowing the phone layout further.

The existing `reply_to_id` is the source of the relationship. This release performs
no content migration, inserts, notification replay, or identity/permission change.
Root-post pagination retains its existing row cursor. A paged reply reads only its
missing same-post ancestors; contextual rows deduplicate when LOAD MORE reaches them.
Deleted targets leave their replies visible with the unavailable-context message.

## Verification

- Reference: `docs/design-system.md`, existing Intel `CommentThread`.
- Actual public discussion: `/voyagers/posts/e17787f8-de4e-5a39-b1b5-4543cd7c717e`.
- Phone first: 390 × 844; document width 390, three correct parent/reply pairs.
- Desktop: 1440 × 1000; document width 1440, same pairs and reading order.
- Screenshots below use the local branch UI with read-only production content.
- 40px avatars, original Courier Prime/body text and 12px minimum labels retained.
  Reply rail uses the existing divider token, 12px phone / 20px desktop padding.
- No further indentation for replies to replies; all vote/reply/profile controls remain.
- Pure regression coverage: ordering, deeper replies, full 20-row page with shared
  ancestors, cross-post rejection, missing/cyclic targets, cache edits/deletion and
  context deduplication on LOAD MORE. No test contacts a database or sends email.
- Local gates: design check, TypeScript, lint (0 errors; existing warnings), all
  139 test files / 1,260 tests, and production build passed.
- Preview and post-release evidence is recorded separately in the operator audit;
  publication does not require writing or recreating any discussion records.

![Phone reply pairs](phone.jpg)

![Desktop reply pairs](desktop.jpg)
