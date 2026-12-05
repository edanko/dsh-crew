# 003 Operations

## Recovery

- **A member session already exists** — Crew sends the new brief as a message instead of starting another child.
- **A turn ends without `crew_report`** — the last assistant message becomes the report, and the work moves to `review`.
- **The provider is over budget or the start fails** — the work moves to `failed` with the reason in `report`.
- **Crew restarts** — `state.json` is read again; sessions are resolved lazily. `queued` work is picked up by the next dispatch or report.
- **A stray activity record** — the ledger is bounded by the Memory setting and is pruned on write.

## Retention

State lives in `~/.dsh-crew/` (one crew per user), overridable with `DSH_CREW_DIR`. `state.json` holds members, groups, work, notes, skills, settings and a bounded activity array. Work records are not pruned automatically; archive members instead of deleting them, and keep the board short by rerunning into new records only when needed.

## Troubleshooting

- **No Crew entry in the sidebar** — the bundle is not in the profile. Run the install command again and restart DSH.
- **The panel shows “That session is not in the list yet”** — the session catalog has not caught up; refresh once. The conversation still exists.
- **A member cannot write where it needs to** — change its approval policy in Members → Edit, or point its directory at the right place.
- **Work is stuck in `queued`** — the parallelism limit is reached; finish or stop something, or raise Delegation → Max parallel work.
- **The Lead answers without hiring** — its prompt says to hire only when asked. Demand dispatch explicitly, or ask it to hire by name.
