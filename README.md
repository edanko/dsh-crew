# Crew

[![CI](https://github.com/edanko/dsh-crew/actions/workflows/ci.yml/badge.svg)](https://github.com/edanko/dsh-crew/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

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
dsh plugin --profile web add github:edanko/dsh-crew
```

For a local checkout, `add link:/path/to/dsh-crew` installs it the same way.

Restart DSH. The bundle patch and the panel are read at startup, so a running process does not pick
up a newly added bundle. After the restart a **Crew** entry sits in the left sidebar.

## First run

1. Click **Crew**, then **Open Lead**.
2. Ask for something a person would do: “Research three competitors and write a short brief.”
3. The Lead hires a member (or reuses one), dispatches the work, and returns. Open the member's conversation from **Work → Open session** when you want the full trace.
4. **Work → Needs you** lists the work waiting for you. The badge says what it waits for — *Awaiting
   answer*, *Awaiting review*, *Blocked*, *Failed* — so the panel never asks you to interpret a
   status code.
5. When a member needs a decision it reports one concrete question, shown with an answer box on the
   Overview and on the work itself. Answering sends it back to the same member and the work resumes;
   you never have to open the session to answer.

## The panel

Crew renders its own controls rather than importing a Harness Client package — DSH's plugin guidance
forbids that, because the primitives are not a published module and a throwing import blanks the slot.
Instead the tab strip, section headers, list rows and buttons copy the host's own management pages,
the stylesheet uses only host tokens (no literal colour), and every string goes through the Client
locale service, so the panel follows the interface language and both themes.

## Settings

All settings live in the panel's **Settings** tab and apply without a restart:

| Group | What it controls |
|---|---|
| Models | Default provider, model and reasoning effort for members |
| Delegation | How many pieces of work run at once |
| Approvals | Default permission preset (`read-only`, `workspace-write`, `danger-full-access`) |
| Isolation | `isolated` (a directory per member under `.dsh-crew/work`), `shared` (the workspace), or `custom` (a root you choose), plus a **prepare command** run once in an empty member directory |
| Lead | Persona and standing brief added to the Lead's prompt |
| Schedules | The time zone used to fill `DTSTART` when a rule does not name one |
| Memory | Character limits for notes, skills and the activity ledger |
| Language | The language the Lead and members write in (`en`, `ru`) |
| Reports | How much the Lead says in a report |

Each member can override the provider, model, reasoning effort, directory and approval policy. Empty means inherit.

## Isolation and the prepare command

A member gets its own directory, but an empty directory is not isolation: a member asked to change a
repository will either work elsewhere or fail. Set **Settings → Isolation → Prepare command** to
populate it once, before the member's first dispatch:

```sh
git worktree add "$DSH_CREW_DIR" -b "crew/$DSH_CREW_MEMBER_ID" HEAD
```

It runs with `sh` in the isolation root, with these variables, and has ten minutes:

| Variable | Value |
|---|---|
| `DSH_CREW_DIR` | the member's directory — build the checkout here |
| `DSH_CREW_MEMBER`, `DSH_CREW_MEMBER_ID` | the member's name and id |
| `DSH_CREW_WORKSPACE` | the workspace the panel is working in |
| `DSH_CREW_ROOT` | the isolation root, where the command runs |
| `DSH_CREW_WORK`, `DSH_CREW_TITLE` | the work that triggered preparation |

The command runs only when the directory is empty, so a prepared checkout is never rebuilt. A command
that fails, times out, or succeeds without producing anything in `$DSH_CREW_DIR` fails the work and
records its output — silence would mean the member works outside its isolation. A member can override
the command in **Members → Edit**.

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

## Development

Crew has no build step and no runtime dependencies: `index.js`, `client.js` and `lib/` are the artifacts.

```sh
npm install     # test toolchain only (react, react-dom, jsdom)
npm test        # domain, host wiring, Lead creation, decoration, prepare/stages/questions, panel render
npm run syntax  # node --check over every artifact
npm run pack:check   # every file the bundle loads survives `npm pack`
```

`tests/panel.mjs` renders the real client bundle in jsdom and asserts what a person sees: the tab strip
with its roles, each tab's content, and that the stylesheet uses host tokens only. Without the test
toolchain installed it skips and says so; under CI it fails.

CI runs on Node 22 and 24, and a second job checks the published tarball is complete — a file missing
from `package.json`'s `files` breaks every install while the checkout still works. `main` requires
those checks; force pushes and deletions are blocked.

## License

MIT
