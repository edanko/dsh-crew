# 001 Concepts

Crew has five concepts. Each has one meaning.

| Concept | Definition | Rules |
|---|---|---|
| Lead | A DSH conversation with the Crew tools and a short roster section in its prompt | One per workspace. Created on first use. Its session id is in `state.json` |
| Member | A named, durable child agent with a role, a brief, an optional model, a working directory and an approval policy | Names are unique forever, including archived members. One member can run one piece of work at a time in practice; the parallelism limit is global |
| Group | A named set of members | Optional. Removing a group unassigns its members. A group has no agent of its own |
| Work | One request sent to one member, with a title, a brief, a status, a report, supplements and an optional rerun link | Status is one of `queued`, `running`, `waiting`, `review`, `done`, `blocked`, `failed`, `cancelled`. A member's session is the step log; Crew stores only the outcome |
| Stage | What a piece of work is waiting for, derived from its status and its question | One stage per work item, read the same way by the panel, the API and the Lead's tools. `person/*` means nothing moves without a person |
| Question | The one thing a member cannot decide, when its report asks | At most one per work item, one sentence, cleared by an answer or the next running turn |
| Note / Skill | Two bounded text values per member | Injected into the member's next prompt. They are not a vector memory and they are not ranked |

Deliberately absent: departments with their own agents, group chat rooms, a Feishu bridge, a second scheduler, a second approval flow, a trace table. Each would either duplicate a host mechanism or add a concept without a user question behind it. Also absent, from the reference design: Source, Trigger, Thread, Channel, Policy, Mandate and Eval. They make an *untrusted event stream* safe to act on; Crew's only source is the person in front of it.

## Status

- `queued` — waiting for a parallel slot.
- `running` — the member's session is working, or was started and has not reported yet.
- `waiting` — the member asked for a decision.
- `review` — a report is waiting for you.
- `done`, `blocked`, `failed`, `cancelled` — terminal until someone reruns.

## Stage

The status says what the record is; the stage says whom it waits for. The first matching row wins.

| Stage | When | Panel label |
|---|---|---|
| `person/answer` | The work has a question, or reports `waiting` | Awaiting answer |
| `person/review` | A report is waiting for you | Awaiting review |
| `person/blocked` | The member cannot continue | Blocked |
| `person/failed` | The start or the turn failed | Failed |
| `working/queued` | Waiting for a parallel slot | Queued |
| `working` | The member is working | Working |
| `ended` | Done, cancelled | Ended |

`person/*` is the whole of **Needs you**, and `counts.needsPerson` equals the length of that list by
construction — one function, `workStage`, decides for every view.
