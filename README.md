# Crew

A lead conversation that hires named specialists, runs their work in real DeepSeek Harness sessions, and shows only what needs a person.

Crew is one idea implemented as a thin layer over what DSH already has:

- **Lead** — a normal DSH conversation. You talk to it; it hires, dispatches and reports.
- **Member** — a named, durable child agent session with a role, a brief, an optional model, its own working directory and its own approval policy.
- **Group** — a named set of members. Groups organize the roster and give the panel a merged feed; they are not a second chat system.
- **Work** — one request sent to one member. It has a status, a report, supplements and a rerun; its steps live in the member's session log, not in a parallel ledger.
- **Notes / skills** — two small text files per member, injected into that member's next piece of work.

Nothing here re-implements chat, scheduling, approvals or the session log. The panel is a board; conversations open in DSH's own chat.

## Install

Requirements: DSH with the Web GUI, and `dsh` on your `PATH`.

```
dsh plugin --profile web add link:/home/egor/src/dsh-crew
```

Restart DSH. The bundle patch and the panel are read at startup, so a running process does not pick
up a newly added bundle. After the restart a **Crew** entry sits in the left sidebar.

## First run

1. Click **Crew**, then **Open Lead**.
2. Ask for something a person would do: “Research three competitors and write a short brief.”
3. The Lead hires a member (or reuses one), dispatches the work, and returns. Open the member's conversation from **Work → Open session** when you want the full trace.
4. **Work → Needs you** lists finished work waiting for review, blocked work, and work that needs a decision. Open it, read the report, then **Done**, **Rerun**, or **Stop**.

## Settings

All settings live in the panel's **Settings** tab and apply without a restart:

| Group | What it controls |
|---|---|
| Models | Default provider, model and reasoning effort for members |
| Delegation | How many pieces of work run at once |
| Approvals | Default permission preset (`read-only`, `workspace-write`, `danger-full-access`) |
| Isolation | `isolated` (a directory per member under `.dsh-crew/work`), `shared` (the workspace), or `custom` (a root you choose) |
| Lead | Persona and standing brief added to the Lead's prompt |
| Schedules | The time zone used to fill `DTSTART` when a rule does not name one |
| Memory | Character limits for notes, skills and the activity ledger |
| Language | The language the Lead and members write in (`en`, `ru`) |
| Reports | How much the Lead says in a report |

Each member can override the provider, model, reasoning effort, directory and approval policy. Empty means inherit.

## Files on disk

```
~/.dsh-crew/
  state.json          members, groups, work, notes, skills, settings, activity
  work/<member>/      each member's isolated working directory
```

One crew per user, not per workspace. Set `DSH_CREW_DIR` to keep state elsewhere. The Lead runs under the bundle's own `dsh-crew-lead`
preset, in the workspace of the most recent conversation, and is titled **Crew Lead**.
`DSH_CREW_MEMBER_PRESET` and `DSH_CREW_PROVIDER` change the member preset and the subagent provider.

## Limits

- Members share this machine. Isolation is a directory, not a sandbox; the approval preset is the real boundary.
- The Lead sees a roster and a short board, not every session. That is intentional.
- Crew does not bridge to external chat apps. Use DSH's own channels.
- The activity ledger is bounded and derived from Crew records, not a second audit log.

## License

MIT
