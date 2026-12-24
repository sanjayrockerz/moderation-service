# MOD0R-02 — Decision and Policy Formulation

## Classification is not a policy outcome

The source has at least three different result layers:

1. **Pattern/dictionary layer:** category matches, enabled-rule checks, whitelist/false-positive filters and severity labels (`anon-chat/moderation/pattern-matching.service.ts:168-243`; `profanity-dictionary.service.ts:302-348`).
2. **Pipeline result:** aggregated flags, confidence/severity metadata, `requiresReview`, and final action (`moderation-pipeline.service.ts:342-399,604-661`). The action enum includes PASS/FLAG/REJECT/REVIEW, but final action code yields REVIEW or PASS, not FLAG/REJECT. Event emission checks FLAG (`:876-914`), creating an internal inconsistency.
3. **Policy decision:** AutoDecisionEngine takes scan result plus context/strike snapshot and returns action/reason/severity/confidence (`reporting/auto-decision-engine.service.ts:263-437`). Gateway/report service then applies or records actions; the engine's output is not itself enforcement.

## Inputs that are actually visible in source

- Scan input: message ID, session ID, sender ID, content, created time and idempotency key.
- Pipeline: layer outputs/flags and review priority; external Perspective score only when explicitly enabled/configured.
- Auto-decision: source (SEND vs REPORT_SUBMIT), actor/target IDs, session/message IDs, scan, intent scan, escalation signal, report counts/confirmed reports, ban status, progressive action, shadow mode and current time.
- Report priority/severity: coarse rule based on selected critical flags vs any flags vs none (`report.service.ts:626-647`). This is not classifier confidence.
- GroupMessageService's current auto-decision call uses synthetic message ID and hard-coded zero reports, no ban, no progressive action (`chat-backend/services/group-message.service.ts:697-782`).

## Formulation boundaries

No single scalar score or universal threshold is evident in the inspected source; do not invent one. Severity labels, classifier confidence, `requiresReview`, report priority/severity, report counts and progressive-action category are separate inputs. The AutoDecisionEngine contains explicit branch thresholds and risk promotion (`:263-437`); these should be recorded rule-by-rule from code during policy review rather than summarized as an assumed weighted score.

For message send, source indicates automated actions can hide/block or restrict, and escalate to humans. For report submission, report count/progression and flags influence warning/ban/escalation decisions. The report decision executor persists/audits and applies side effects (`report.service.ts:787-980+`). Errors fall back to ALLOW (`:801-870`): a deliberate or accidental fail-open behavior requiring owner policy review.

## Configuration and assumptions

- External Perspective is off by default and unavailable without key; no runtime flag values were read.
- Pipeline layer errors and quota failures are fail-open.
- Normal group moderation supplies a zeroed strike snapshot, so anon report accumulation assumptions do not carry into group sends.
- Normal direct messages do not call these providers in the traced active send path.
- Intent scan input is message content; use and outcome need exact tests/source trace before treating as a classifier.
- Decision output may refer to synthetic scan ID rather than persisted group message ID, complicating audit linkage.

## Evidence and open questions

All statements are VERIFIED_SOURCE against the pinned Chat commit. No scores were calibrated or tested here. Existing tests should establish boundaries without offensive fixtures; none were run. Policy owners must decide false-positive review, outage behavior, severity taxonomy, evidence linkage, moderator thresholds and appeal effects.
