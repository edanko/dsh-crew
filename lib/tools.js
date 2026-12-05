/** The Lead's tools. Every one returns a small JSON value; long text stays in sessions. */
import { clip, text } from './util.js'
import { workStage } from './crew.js'

const output = (render) => ({
  schema: { type: 'object', additionalProperties: true },
  render: render || ((args, value) => [{ type: 'text', text: JSON.stringify(value) }]),
})

const str = (description) => ({ type: 'string', description })
const optional = (description) => ({ type: 'string', description })

/** Build the tools bound to one Lead agent. */
export function leadTools({ crew, sessions, ctx, config }) {
  const tool = (definition) => definition

  const membersView = () => {
    const groups = new Map(crew.groups().map((g) => [g.id, g.name]))
    return crew.members().map((m) => ({
      name: m.name,
      role: m.role,
      group: m.groupId ? groups.get(m.groupId) || '' : '',
      brief: clip(m.brief, 200),
      busy: crew.busyMemberIds().has(m.id),
    }))
  }

  const dispatch = async (memberName, brief, title) => {
    const member = crew.member(memberName)
    if (!member) throw new Error(`No member named "${memberName}". Hire one first with crew_hire.`)
    const work = crew.createWork({ memberId: member.id, title, brief, by: 'lead' })
    sessions.dispatch(work.id).catch(() => undefined)
    return { work: work.id, member: member.name, status: crew.workItem(work.id).status, title: work.title }
  }

  return [
    tool({
      name: 'crew_members',
      description: 'List the crew: names, roles, groups, and whether each is busy. Call before hiring or dispatching when unsure who exists.',
      parameters: { type: 'object', properties: {} },
      output: output(),
      execute: async () => ({ members: membersView(), groups: crew.groups().map((g) => ({ name: g.name, brief: g.brief })) }),
    }),
    tool({
      name: 'crew_hire',
      description: 'Hire one named specialist. Give a name, a role, and a complete brief that says how they work; the brief is all they will know about the job.',
      parameters: {
        type: 'object',
        properties: {
          name: str('Short unique name, e.g. "Ada" or "Rhea".'),
          role: optional('One-line role, e.g. "researcher" or "editor".'),
          brief: optional('Standing instructions: how this person works, what good output looks like.'),
          group: optional('Optional group name; it is created if it does not exist.'),
        },
        required: ['name'],
      },
      output: output(),
      execute: async (args) => {
        let groupId = ''
        if (text(args.group)) {
          const existing = crew.group(args.group)
          groupId = existing ? existing.id : crew.addGroup({ name: args.group }).id
        }
        const member = crew.addMember({ name: args.name, role: args.role, brief: args.brief, groupId })
        return { member: { name: member.name, role: member.role, group: crew.group(member.groupId)?.name || '' } }
      },
    }),
    tool({
      name: 'crew_update',
      description: 'Change a member’s role, brief, group, or approval policy. Use it when the user asks; do not rewrite briefs on your own.',
      parameters: {
        type: 'object',
        properties: {
          name: str('Existing member name.'),
          role: optional('New one-line role.'),
          brief: optional('New standing brief.'),
          group: optional('New group name, or "" to remove.'),
          approval: { type: 'string', enum: ['read-only', 'workspace-write', 'danger-full-access'], description: 'Permission preset for this member’s sessions.' },
        },
        required: ['name'],
      },
      output: output(),
      execute: async (args) => {
        const member = crew.member(args.name)
        if (!member) throw new Error(`No member named "${args.name}".`)
        const patch = {}
        if (args.role !== undefined) patch.role = args.role
        if (args.brief !== undefined) patch.brief = args.brief
        if (args.approval !== undefined) patch.approval = args.approval
        if (args.group !== undefined) {
          const group = text(args.group)
          patch.groupId = group ? (crew.group(group)?.id || crew.addGroup({ name: group }).id) : ''
        }
        const next = crew.updateMember(member.id, patch)
        return { member: { name: next.name, role: next.role, group: crew.group(next.groupId)?.name || '' } }
      },
    }),
    tool({
      name: 'crew_dispatch',
      description: 'Assign one piece of work to one member. Returns immediately; the member works in its own session and reports back. Use separate calls for genuinely independent work.',
      parameters: {
        type: 'object',
        properties: {
          member: str('Member name.'),
          title: optional('Short title; defaults to the first line of the brief.'),
          brief: str('The complete task, including acceptance criteria. The member does not see this conversation.'),
        },
        required: ['member', 'brief'],
      },
      output: output(),
      execute: async (args) => dispatch(args.member, args.brief, args.title),
    }),
    tool({
      name: 'crew_say',
      description: 'Send a steering message to a member’s current session without opening new work, e.g. a correction or an extra fact.',
      parameters: {
        type: 'object',
        properties: { member: str('Member name.'), text: str('What to tell them.') },
        required: ['member', 'text'],
      },
      output: output(),
      execute: async (args) => {
        const member = crew.member(args.member)
        if (!member) throw new Error(`No member named "${args.member}".`)
        await sessions.message(member.id, args.text)
        return { sent: true, member: member.name }
      },
    }),
    tool({
      name: 'crew_work',
      description: 'Read the work board, or one work item. Each row is title, member, stage (what it waits for) and the latest report; an open question appears as `question`.',
      parameters: {
        type: 'object',
        properties: { work: optional('Work id to read; omit for the board.'), status: optional('Filter by status.') },
      },
      output: output(),
      execute: async (args) => {
        if (args.work) {
          const item = crew.workItem(args.work)
          if (!item) throw new Error('No such work.')
          return { work: item, member: crew.member(item.memberId)?.name || '' }
        }
        const list = crew
          .work()
          .filter((w) => !args.status || w.status === args.status)
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .slice(0, 40)
          .map((w) => ({
            id: w.id,
            title: w.title,
            member: crew.member(w.memberId)?.name || 'former member',
            stage: workStage(w),
            question: w.attention?.question,
            report: clip(w.report, 400),
          }))
        return { work: list, counts: crew.counts() }
      },
    }),
    tool({
      name: 'crew_note',
      description: 'Save durable notes or a skills handbook for one member. Notes are injected into that member’s next work.',
      parameters: {
        type: 'object',
        properties: {
          member: str('Member name.'),
          notes: optional('Replace the standing notes; omit to keep them.'),
          skills: optional('Replace the skills handbook; omit to keep it.'),
        },
        required: ['member'],
      },
      output: output(),
      execute: async (args) => {
        const member = crew.member(args.member)
        if (!member) throw new Error(`No member named "${args.member}".`)
        if (args.notes !== undefined) crew.setNote(member.id, args.notes)
        if (args.skills !== undefined) crew.setSkill(member.id, args.skills)
        return { saved: true, member: member.name }
      },
    }),
    tool({
      name: 'crew_schedule',
      description: 'Create a recurring reminder that delivers a prompt to this Lead conversation at an RFC 5545 rrule. Use only when the user asks for something recurring.',
      parameters: {
        type: 'object',
        properties: {
          title: str('Task name, at most 120 characters.'),
          prompt: str('What to do at each occurrence.'),
          rrule: str('RFC 5545 subset with DTSTART and RRULE, as the schedule tool documents.'),
        },
        required: ['title', 'prompt', 'rrule'],
      },
      output: output(),
      execute: async (args, exec) => {
        const service = ctx.get('schedule')
        if (!service) throw new Error('Scheduling is not available in this profile')
        const agent = exec.agent || (await sessions.ensureLead())
        let rrule = text(args.rrule)
        const zone = sessions.settings().schedule?.timeZone || ''
        // Fill the configured zone only when the rule does not carry one of its own.
        if (zone && /^DTSTART[:;]/.test(rrule) && !/^DTSTART;TZID=/m.test(rrule)) {
          rrule = rrule.replace(/^DTSTART[^:\n]*:/m, `DTSTART;TZID=${zone}:`)
        }
        const created = await service.create(
          {
            title: clip(text(args.title), 120),
            prompt: text(args.prompt),
            timing: { kind: 'rrule', rrule },
            target: { kind: 'session', sessionId: agent.id },
          },
          agent.id,
        )
        return { scheduled: true, id: created?.id || '', title: text(args.title) }
      },
    }),
  ]
}
