# 004 Verification

What was checked, and how.

## Automated

- `node tests/smoke.mjs` — store, domain and settings: creation, uniqueness, status lifecycle,
  supplements, persistence round trip, settings merge and rejection of unknown groups.
- `node tests/host.mjs` — with stand-in DSH services: same-origin rejection, state view, member and
  group actions, work dispatch/supplement, settings save, every Lead tool has an output declaration,
  `crew_hire` and `crew_work` return their values, and both prompts contain the language and report style.
- A client module harness loads `client.js` with a minimal module loader and React stub, runs `apply`
  against a fake context, and asserts that the sidebar entry and the `main` panel are both registered.

## Live, before the restart

The host half was already loaded by HMR through the installed bundle:

- `GET /api/crew/state` returned the full view; the same request without `x-crew: 1` returned 403.
- A member was created, a Lead session was created through `sessionController.create`, and a dispatch
  produced a real child session that ran to `review`. That exercises `subagents.startActivation`,
  the parent/root relationship, the prompt, the event listener and report capture.
- The work record kept its session id in `~/.dsh-crew/state.json`.

## Lead creation

`tests/lead.mjs` covers the failure seen in the running GUI:

- the Lead is created inside the workspace of the most recently active Session and with the
  `dsh-crew-lead` preset declared by this bundle, titled **Crew Lead**;
- a stored Lead session that runs a different preset is replaced, not reused;
- the Crew tools are registered on the returned agent.

The live failure it fixes: a session created without a `workspaceId` is unassigned, so the client
catalog does not list it; opening an unlisted id falls through to DSH's "choose workspace" flow and
creates a different, plain chat. The panel now also waits for the catalog to list the Lead before
opening it.

## Preset config

The `dsh-crew-lead` preset mounts DSH plugins directly, so it must carry their required configs:
`tool-fs-search.sampleOverCapGlobResults` and `tool-todo.allowParallelInProgress`. Both are declared
in `cordis.patch.yml` and were validated by loading each mounted plugin's `Config` schema:

```
node -e "import('@deepseek-ai/dsh-tool-fs-search/lib/index.js').then(m => m.Config({ sampleOverCapGlobResults: false }))"
```

If a future required key is added, the plugin now logs the failure and falls back to `standard` for the
Lead, so the panel stays usable while the preset is repaired.

## Delegation is enforced, not requested

The first live Lead session (`session-f6836eba…`) had the full tool surface and did the work with
`bash`, `read` and `grep` for fifteen steps without dispatching. The session log showed `[Crew]` in
the system prompt and every `crew_*` tool in the request header, so registration and prompting were
correct; the tool surface was the problem.

The first fix removed the shell; the second live session (`session-bd39535f…`) then spent its turn
reading eight files with `read`/`grep` and never dispatched. Reading is doing the work.

The first attempt at that fix broke decoration entirely: `tools.restrict({ allow: [...crew tools] })`
throws because an `allow` list may name only tools known to the scope chain, and crew tools are the
agent's own registrations. The exception reached the decoration catch, which disposed the prompt
section and the crew tools; the session (`session-0acca773…`) consequently had no `[Crew]` and no
`crew_*` tools at all, only the profile's 303 global tools.

The Lead now runs with:

- a preset with no filesystem, shell, todo or web;
- `tools.restrict({ allow: ['skill', 'ask_user_question'] })`, naming only global/preset tools, with
  a retry that drops a name the profile does not have;
- a `tools.guard` that denies every call outside `LEAD_TOOLS`, so a tool registered after decoration
  is still refused;
- a `complete: true` prompt section, so Kartta/REA/Mnemon prompt guidance does not survive.

`tests/lead.mjs` asserts the allow list names no crew tool, that `crew_dispatch` is guarded through,
and that `mcp__kartta__grep` and `bash` are denied by the guard. The same shape is used by
`dsh-superagent`: `restrict({ allow: [...] })` naming only global tools plus
`guard(execution => …)`, with `complete: true` on its orchestrator prompt section.

## Archived Lead

The panel kept returning `session-0acca773…` after it was archived: `ensureLead` checked only that the
session resolved and ran the Lead preset. An archived session satisfies both, but the client catalog
does not list it, so opening it fell through and the person ended up in a plain `standard` session
(`session-24f9442d…`). That session explains the "same problem": it was never the Lead, so it was
never decorated, and it used Kartta/REA as any ordinary chat would.

Reuse now also requires `!archivedSessionIds.includes(id)` and membership in a Workspace's
`sessionIds`; otherwise a new Lead is created and attached. `tests/lead.mjs` covers the archived
case. `POST /lead` revalidates on every call, so archiving the Lead while the plugin runs is enough.

## Preset mode

Opening a blank Session in the Web UI selects the default preset, so the Lead could come back in
`standard` mode even with the right header. Crew now re-selects `dsh-crew-lead` on
`agent-preset/selected` and when the Lead is ensured. `tests/lead.mjs` drives the event and asserts
the correct `select(agent, 'dsh-crew-lead')` call.

## Decoration is fail-soft and self-reporting

A single catch around the whole decoration disposed the Lead's prompt *and* tools whenever any one
step threw, which hid the cause across several restarts (`session-f59fb43a…` had the Lead preset in
its header, no `[Crew]`, and no `crew_*` in a 303-tool header). Each step now runs independently, and
the first failure is stored as `state.lastError` and shown by the panel:

```
Plugin error — restrict: tools.restrict() names unknown global tool …
```

`GET /api/crew/state` exposes `debug.build` (matched against `lib/version.js`) and
`debug.lastError`, so a running process can be compared with the checkout without guessing whether a
restart took.

## The real cause, found in the loaded source

`session-f59fb43a…` (created 04:17:53) ran under the process started 04:17:34, which had loaded
commit `1bdb405` — and that commit still contained a leftover line from an earlier iteration:

```js
if (this.isLead(agent)) disposers.push(agent.ctx.tools.restrict({ allow: LEAD_TOOLS }))
```

`LEAD_TOOLS` names the crew tools, which live in the agent's own scope. `restrict` rejects that, the
throw reached the single outer `catch`, and the catch disposed everything — the prompt section, the
guard and the crew tools. The session kept its `dsh-crew-lead` header and title while behaving like
a plain chat with 303 profile tools.

That line is gone, and `tests/decoration.mjs` now pins the behaviour against a fake that implements
the real `restrict` rules: own registrations are exempt, `allow` may name only known globals, guards
run at execution time. It asserts the Lead ends with the prompt, the two crew tools, exactly one
restriction naming only globals and a guard that refuses `mcp__kartta__grep` and `bash`; that the old
mistake throws loudly; and that a failing restriction is recorded without taking the prompt or tools
with it.

## The v0.3 features

`tests/workflow.mjs` covers the three adoptions from the reference design:

- **Stages** — every status maps to one stage; `person/*` covers review, answer, blocked and failed;
  `counts.needsPerson` equals the number of `person/*` rows; an answered question clears the stage.
- **Questions** — a `waiting` report with a question stores `attention`, shows as `person/answer`,
  and is cleared by an answer or the next running turn. `tests/host.mjs` drives the real route.
- **Prepare command** — runs once in the isolation root with the execution variables, does nothing
  when the directory already has content, reports a failing command's output, and treats a command
  that leaves `$DSH_CREW_DIR` empty as a failure.

The last rule came out of writing the test: the first version asserted a relative `echo > file` put a
file in the member directory, and it did not — the command runs in the root. A command that exits 0
without populating the directory would have left the member working outside its isolation, which is
exactly the live failure this feature addresses (`rhodes-iae7` was empty while the member `cd`-ed into
the repository 68 times).

## A recorded failure must not outlive its cause

The panel showed `approval: this.applyApproval is not a function` hours after the method was restored
and hours after the checks passed, because `state.lastError` was written on failure and never cleared.
Two fixes:

- a step that succeeds clears a stored failure of the same name (`settle(where)`), so the record
  describes a current problem rather than the last one ever seen;
- the panel shows the failure's age, `Plugin error — approval (2h ago): …`, which makes a stale record
  visible instead of authoritative. The message no longer repeats the step name, which the panel
  already prints;
- a record written by a **previous process** is dropped at startup, because it describes a build that
  is no longer running. Decoration re-records anything still broken.

`tests/decoration.mjs` covers both directions: a throwing approval step records, and the same step
succeeding later clears it.

## The panel

`tests/panel.mjs` mounts the real browser artifact in jsdom and asserts what a person sees, rather than
trusting the source:

- the module registers one sidebar entry and one `main` panel, and its `inject` names only services;
- the panel polls its state route and renders the root, header and summary from the dictionary;
- the page is one scroll container holding one centred `max-width` column, and the tab strip and the
  panel both sit inside it;
- the tab strip is a labelled `role="tablist"` with five `role="tab"` buttons, one `aria-selected`,
  `tabindex=-1` on the rest, ids with `aria-controls`, a panel labelled by the selected tab, and
  ArrowRight moving the selection;
- every tab renders its own content — the roster, the groups with their brief, the work board, the
  settings groups including the prepare command — and exactly one tab stays selected;
- the question a piece of work waits on is on the page with its answer control;
- the stylesheet is injected with the panel and contains **no literal colour** (the test fails on any
  `#hex`, `rgb()` or `hsl()`);
- the `ru` dictionary covers every `en` key and no key renders as itself.

React, react-dom and jsdom are borrowed from a sibling checkout; the plugin keeps its no-build,
no-dependency property.

## Pending the restart

The running process still holds the pre-fix modules, so these were verified by test rather than live:

- synchronous `Store.update` and the response bodies that depend on it;
- `crew_report` registration after a work knows its session id;
- the per-member permission preset;
- the four-tab panel with Groups, rendered in the real Web GUI;
- the Lead's own tools, which need a Lead turn to call.

After `dsh web` restarts and the page is refreshed, open **Crew**, click **Open Lead**, and give it one
task; that exercises the remaining paths end to end.

## Repository

Published as `github.com/edanko/dsh-crew` (MIT). CI runs on every push to `main` and every pull request:

| Job | What it proves |
|---|---|
| `test (node 22)`, `test (node 24)` | the whole suite passes on both ends of the declared engine range |
| `package contents` | every file the bundle loads survives `npm pack` — a file missing from `files` breaks every install while the checkout keeps working |

`main` is protected with required status checks from those three jobs and a strict (up-to-date) branch
requirement, force pushes and deletions blocked, and **Include administrators disabled** so the owner
can still push directly. `delete_branch_on_merge` is on, so a merged pull request cleans up its branch.

Renovate keeps the test toolchain and the workflow actions current, pins action digests, and groups
routine minor and patch bumps.

The panel test was flaky until it stopped sleeping: it waited a fixed 60 ms, which passed locally and
failed on a slower CI runner. It now polls a named condition and reports which one timed out.
