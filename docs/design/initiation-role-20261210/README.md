# Initiation invitation role policy · 2026-12-10

Guest and Applicant keep the floating invitation on browsing routes, including direct arrivals and refreshes. Voyager and Architect hide it. This uses the current profile role exposed by AuthProvider, not the effective access role or any order/payment history. An Applicant with a refunded membership therefore sees the invitation.

Authentication loading suppresses the invitation to avoid flashing it for a member. Dashboard's visible original entry, destination/task routes, dialogs and the keyboard retain their existing exclusions. The Dashboard invitation cue follows the same role rule; unread updates continue to use the stronger arrow cue and exact-content reading acknowledgements.

The notification result/provider no longer carries payment eligibility. Its extra order-history queries are removed. No changes to orders, membership roles, access policy, prices, fulfillment or database schema.

Validation passed:

- design:check, TypeScript, lint (0 errors, 26 existing warnings), 1262 tests across 139 files, production build.
- feed-compose-layout browser checks: four roles, upgrade and downgrade, auth loading, notification outage, Feed composition placement, update arrows, original 88px height, reduced motion, 320/390/1440px and enlarged text.
- initiation-direct-entry browser checks: Guest/Applicant direct arrival and refresh on six browsing routes; Voyager/Architect absent without any payment record; historical-payment Applicant remains visible; Dashboard visibility and excluded routes.
- initiation-updates browser checks: exact revision reads, account isolation, foreground dwell, interrupted exposure, failures and unread preservation.

All local browser services use in-memory fixtures and placeholder credentials. Production verification uses the existing Applicant browser session after release, with read-only navigation only.
