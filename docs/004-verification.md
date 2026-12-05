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

## Pending the restart

The running process still holds the pre-fix modules, so these were verified by test rather than live:

- synchronous `Store.update` and the response bodies that depend on it;
- `crew_report` registration after a work knows its session id;
- the per-member permission preset;
- the four-tab panel with Groups, rendered in the real Web GUI;
- the Lead's own tools, which need a Lead turn to call.

After `dsh web` restarts and the page is refreshed, open **Crew**, click **Open Lead**, and give it one
task; that exercises the remaining paths end to end.
