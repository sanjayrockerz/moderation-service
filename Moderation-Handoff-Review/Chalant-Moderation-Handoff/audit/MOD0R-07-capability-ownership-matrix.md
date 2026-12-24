# MOD0R-07 — Capability Ownership Matrix

| Capability | Anonymous Chat | Normal Chat | Community / Messaging | Portability / next status |
|---|---|---|---|---|
| Detection | Anon pipeline scans SEND | DM no scanner found; Group scans | basic validation active; friend-aware engine test route only | Rule interface concept reusable; contextual rules need domain policy |
| Classification | profanity/patterns, optional Perspective | Group reuses selected classes | friend-aware relationship score/prototype | Normalize outputs; don't transfer thresholds or context |
| Policy evaluation | AutoDecisionEngine report/strike/session policy | Group uses engine with zero strike snapshot; DM no automated decision | Community governance ban; prototype Messaging rules | Decision policy owners remain domains until approved |
| Context acquisition | anon session/pair/participant/report | account/conversation/member/block | channel/community/member/friend recipient | Owner service supplies minimum authorized context |
| Report intake | session/user/message | message/user/conversation + snapshot | community entity only | Intake concepts reusable; schemas differ and payload contract incomplete |
| Evidence management | session hold + context/flag evidence, source linkage uncertain | report context snapshot and moderation records | full report in Community DB, event omits it | Owner-local data custody; central retrieval needs privacy contract |
| Human review | dashboard/queue/escalation with volatile fallback | staff queue/actions/audit | no verified active review route; service methods dormant | Shared workflow candidate, not direct reuse of current queues |
| Decision ownership | Chat local auto/human workflow | Chat staff/group governance | Community owns membership ban; messaging friend engine not canonical | Policy and governance separate |
| Enforcement | Chat message/session/match state | Chat message lifecycle, block, group mute | Community membership + Messaging fence + Realtime eviction | Local entity state remains local |
| Acknowledgement | No generic action ack found | no generic moderation ack; community ban is separate | generation/consumer exact ack for ban | Community ban mechanics candidate; content decision receipt needs distinct semantics |
| Appeals | providers exist; maturity uncertain | no active appeal route found | Messaging prototype Redis; no canonical restore | New durable recourse design likely needed; not direct reuse |
| Auditability | ModerationLog and report decisions; queue fallback | audit repository/dashboard/compliance | durable report/ban ops; volatile appeal audit | Shared audit vocabulary candidate; service source of truth local |
| Identity resolution | anon participant/account map; reveal gated | canonical account IDs | account + opaque channel/community IDs | No general cross-service moderator identity contract verified |
| Behavioral signals | report counts, bans, match filters | rate limits, relationship/block/group role | membership/admission and friend-context prototype | Separate scope/time windows/policy; privacy-bound signal contract |

Maturity terms: active source path, registered but uninvoked, diagnostic/test, placeholder, or unknown must remain distinct. This matrix does not approve centralization.

