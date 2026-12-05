# 001 Concepts

Crew has five concepts. Each has one meaning.

| Concept | Definition | Rules |
|---|---|---|
| Lead | A DSH conversation with the Crew tools and a short roster section in its prompt | One per workspace. Created on first use. Its session id is in `state.json` |
| Member | A named, durable child agent with a role, a brief, an optional model, a working directory and an approval policy | Names are unique forever, including archived members. One member can run one piece of work at a time in practice; the parallelism limit is global |
| Group | A named set of members | Optional. Removing a group unassigns its members. A group has no agent of its own |
| Work | One request sent to one member, with a title, a brief, a status, a report, supplements and an optional rerun link | Status is one of `queued`, `running`, `waiting`, `review`, `done`, `blocked`, `failed`, `cancelled`. A member's session is the step log; Crew stores only the outcome |
| Note / Skill | Two bounded text values per member | Injected into the member's next prompt. They are not a vector memory and they are not ranked |

Deliberately absent: departments with their own agents, group chat rooms, a Feishu bridge, a second scheduler, a second approval flow, a trace table. Each would either duplicate a host mechanism or add a concept without a user question behind it.

## Status

- `queued` — waiting for a parallel slot.
- `running` — the member's session is working, or was started and has not reported yet.
- `waiting` — the member asked for a decision.
- `review` — a report is waiting for you.
- `done`, `blocked`, `failed`, `cancelled` — terminal until someone reruns.

`review`, `waiting` and `blocked` are the only statuses that put work under **Needs you**.
