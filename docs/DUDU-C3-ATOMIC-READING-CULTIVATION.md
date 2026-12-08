# C3 — Atomic reading-to-cultivation candidate | 2026-12-08

Owner requested implementation. Parent C2 draft #73 at 0b7819a22d53bd275384df78d95de3b6b0f6cf34. C2 balance and activation policy remain provisional. PR #72 and #71 untouched. C3 is a source candidate, not a production authorization.

P2B reads the current authenticated profile and computes accepted slot rewards. If C3's compile-time gate is ON and status is applied, project Tu Vi from the same completed-minute lineage into reserved storyStates.__duduCultivationT1, then atomically update the same four fields (currency, exp, level, storyStates). No new wallet, collection, request, independent reward producer or change to reconciliation. On duplicate or capped slots no write. Default gate FALSE; no runtime toggle. Node/browser use same pure math.

Draft prospective activation: first accepted transaction sets originMs to the old reading lifetime and cursorMs to the updated one. Prior account EXP/level/Xu and reading receipts remain. No historical backfill or account-level conversion. A minute straddling activation follows existing P2B rounding. Keep formula version; reject unknown T1 metadata, corrupted state, policy/lineage gaps, excessive storyStates keys. Disabling then accruing further reading creates a cursor gap; reactivation requires explicit policy, never auto-credit or erase. Rules readback, real data capacity and profile shape need independent validation.

Ten focused Node tests: gate OFF, ON via test-memory source substitution, atomic transaction, historical cursor, partial minutes, concurrency/retry, errors/UID, bad policy/metadata, capacity, daily cap and browser ordering. Results pending CI. Client honest-play model, not server-attested or independently verified production.

Before enabling: review C2 costs and historical policy, verify Published Rules and actual profile state, implement manual breakthrough receipts/odds/injury and C4 committed UI, test all three authenticated accounts. No live writes, Rules changes, gameplay activation, merge, deploy or reset.
