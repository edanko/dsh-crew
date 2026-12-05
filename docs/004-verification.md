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

The Lead now runs with `tools.restrict({ allow: LEAD_TOOLS })` where the list is only the crew
tools, `skill` and `ask_user_question`; the preset mounts no filesystem, shell, todo or web. Its
prompt says reading the project is the member's job and names the workspace. `tests/lead.mjs`
asserts the restriction includes `crew_dispatch` and excludes `bash`, `edit`, `write`, `read`,
`grep`, `glob`, `read_image` and `tool_call`.

## Pending the restart

The running process still holds the pre-fix modules, so these were verified by test rather than live:

- synchronous `Store.update` and the response bodies that depend on it;
- `crew_report` registration after a work knows its session id;
- the per-member permission preset;
- the four-tab panel with Groups, rendered in the real Web GUI;
- the Lead's own tools, which need a Lead turn to call.

After `dsh web` restarts and the page is refreshed, open **Crew**, click **Open Lead**, and give it one
task; that exercises the remaining paths end to end.
