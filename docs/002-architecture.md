# 002 Architecture

Crew is a DSH bundle with two halves and no build step.

## Host half

| Module | Responsibility |
|---|---|
| `index.js` | Resolves the state directory, constructs the store, domain and sessions, installs listeners and routes |
| `lib/store.js` | Reads and writes `state.json`; serialized mutations; bounded activity |
| `lib/settings.js` | Defaults, merge and validation for panel settings |
| `lib/crew.js` | The only writer of members, groups, work, notes and skills; owns `workStage` |
| `lib/prepare.js` | Runs the prepare command that makes an isolated directory usable |
| `lib/sessions.js` | The Lead session, member child sessions, prompts, reports and permission presets |
| `lib/tools.js` | The Lead's tools |
| `lib/http.js` | Same-origin management API for the panel |

### Sessions

- The Lead is created in a real Workspace: `workspaceRegistry.create(cwd)` (or the existing one from
  `resolveByPath`) supplies `workspaceId`, and `sessionController.create({ sessionId, workspaceId,
  agentPreset: 'dsh-crew-lead' })` creates it. A session created without a Workspace is unassigned,
  and opening it falls through to DSH's "choose workspace" flow, which creates a different session.
  The session is attached to the Workspace explicitly, then renamed **Crew Lead**.
- A stored Lead is reused only while it is still usable: `workspaceRegistry.archivedSessionIds` must
  not contain it, and some Workspace's `sessionIds` must contain it. An archived Lead, or one whose
  Workspace was deleted, resolves and matches its preset but opens as an unassigned chat, so it is
  replaced. `POST /api/crew/lead` revalidates with `ensureLead({ refresh: true })` instead of trusting
  a cached agent, so archiving the Lead from the sidebar is enough to get a new one.
- Decoration keys on the preset as well as the stored id (`isLead`): any session created under
  `dsh-crew-lead` — including one picked from the preset picker — becomes a working Lead.
- DSH's Web UI re-selects its default preset when a blank Session is opened, which would silently
  leave the Lead in "standard" mode. Crew subscribes to `agent-preset/selected` through
  `ctx.inject(['agentPresets'], …)` and re-selects `dsh-crew-lead`; `ensureLead` also selects it.
  The header keeps its creation-time preset, so the selection is unconditional — selecting the
  effective preset again appends nothing — and a rejection after the first turn is ignored.
- The `dsh-crew-lead` preset is declared in this bundle's patch: persona, instructions, time,
  skills and compaction. It has **no shell, no editor and no file access**.
- On top of that, `decorate` installs `tools.restrict({ allow: LEAD_GLOBAL_TOOLS })` for the Lead.
  Two API rules matter here:
  - `allow` may name only tools known to the scope chain (global or preset-inherited). Crew's own
    tools are registered on `agent.ctx`, so they are **exempt** and must not be listed. Naming them
    makes `restrict` throw, and a thrown `restrict` in the decoration catch disposes the Lead's
    prompt section and tools with it.
  - `restrict` only trims what is visible at that moment. A plugin that registers a tool later would
    slip past it, so a `tools.guard` enforces `LEAD_TOOLS` at execution time as well.
- The Lead's prompt section sets `complete: true`, as superagent's orchestrator does. Without it,
  every connected plugin's prompt text (Kartta, REA, Mnemon, tool-search) stays in the system prompt
  and keeps describing tools the Lead no longer has.

  This is deliberate. A Lead that can code does the work itself — the first live session proved it,
  calling `bash` and `read` for 15 steps and never dispatching.
- A member runs as a continuable child: the first dispatch calls `ctx.subagents.startActivation({ provider, name, prompt, parent: lead, cwd, agentOptions })`; later dispatches call `ctx.subagents.sendMessage(lead, member.sessionId, …)`.
- The member's last assistant message is kept on `turn/end` if no report tool call arrived, so a report is never lost.
- A member calls `crew_report` to settle its work early with `done`, `blocked` or `waiting`.

### Permissions

Each member session gets the permission preset from the member, or the default from settings, through `ctx.permissionPresets.set(agent.session, preset)`. That is the real approval and sandbox boundary. The directory is isolation, not security.

## Client half

`client.js` registers a sidebar entry and a `main` panel. It polls `GET /api/crew/state` every four seconds. Opening a conversation calls `ctx.uiWorkspace.openSession(sessionId)` after refreshing the session catalog; the conversation itself is the native DSH chat.

### Why it is hand-written and still native

Crew renders its own controls instead of importing a Harness Client package, because DSH's plugin
guidance forbids that: the primitives are not a published module, they change without notice, and a
throwing import blanks the whole slot entry. The rule is to copy their markup, CSS and behaviour.

So the panel is built from five primitives that mirror the host's management pages:

| Primitive | Copied from |
|---|---|
| `Tabs` | Plugins settings section and dsh-superagent's page: a labelled `role="tablist"` whose tabs carry ids and `aria-controls`, one tab in the tab order, Left/Right/Home/End movement, and the panel labelled by the selected tab |
| `Section` | Plugin Manager: a 14/22 title, a 12/18 count, an optional action |
| `Row` | Plugin Manager cards: title 14/20, description 13/18 tertiary, a hover surface that reaches 8px past the content |
| `Button`, `Input`, `Textarea`, `Select` | host measurement and the `--dsw-alias-button-*`, `--dsw-alias-interactive-*` and focus-ring tokens |
| `Question` | the settings card fill and stroke tokens |

The page layout is the host's too: one scroll container with `28px clamp(20px, 4vw, 48px)` padding,
holding a single `max-width: 960px; margin: 0 auto` column that carries the heading, the tab strip and
the panel. A wide panel therefore centres its content instead of leaving a flush-left stack, and the
tab strip is flat — 20px gaps over a hairline rule, 34px tabs, the active one a raised chip.

Two rules make it belong rather than merely resemble: the stylesheet references only host tokens —
no literal colour, and no host value redefined — and every visible string goes through the Client
locale service (`ctx.locale.register` + `bind`), with `en` and `ru` dictionaries kept in step by a test.

`dsh.client.inject` names the packages whose activation must come first — `dsh-client-locale`, the
conversation and the workspace — and never loads them as modules.

## API

| Route | Purpose |
|---|---|
| `GET /api/crew/state[?models=1]` | The whole panel view |
| `POST /api/crew/lead` | Ensure and return the Lead session |
| `POST /api/crew/member` | `add`, `update`, `archive` |
| `POST /api/crew/group` | `add`, `update`, `remove` |
| `POST /api/crew/work` | `dispatch`, `supplement`, `rerun`, `stop`, `settle` |
| `POST /api/crew/message` | Steer a member's session |
| `POST /api/crew/note` | Save notes and skills |
| `POST /api/crew/settings` | Merge a settings patch |

Every request must carry `x-crew: 1` and come from the serving origin.

## Settings that change behavior

Every setting is read when it is used, not once at startup: models when a member session is created
(or reused), approval when a member session is decorated, isolation when a member directory is
resolved, language and report style when a prompt is assembled, time zone when a schedule is created.
There is no saved-but-unused setting.

## Isolation

`memberDir` resolves the directory; `prepareDirectory` makes it usable once. The prepare command runs
with `sh` in the isolation root (`DSH_CREW_ROOT`), receives the execution variables, and must build the
checkout in `$DSH_CREW_DIR`. Its success is measured by the directory, not the exit code: a command that
exits 0 and leaves the directory empty is a failure, because the member would then work outside its
isolation — the exact failure the feature exists to prevent. Ten-minute budget, matching the reference.

## Questions

`crew_report` takes an optional `question` with status `waiting`. It is stored as `work.attention`,
shown with an answer box, and an answer is delivered to the same durable member session, clearing the
attention and returning the work to `running`. One question at a time, one sentence, because several
questions in prose are how attention gets spent twice.

## Why no Croner, no JSONL, no queue

DSH already has durable sessions, a scheduler, approvals and a session log. Crew's only durable state is the small JSON record that the panel edits. A restart loses nothing that matters; a missing report is recovered from the session's last assistant message.
