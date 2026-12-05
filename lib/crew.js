/** Crew domain: members, groups, work and notes. This is the only writer of those records. */
import { clip, id, now, slug, text } from './util.js'
import { Store } from './store.js'

const WORK_STATUSES = ['queued', 'running', 'waiting', 'review', 'done', 'blocked', 'failed', 'cancelled']
export { WORK_STATUSES }

/**
 * What a piece of work is waiting for, read one way in every view. The first matching rule wins,
 * so a work item has exactly one stage and no view has to interpret a status code itself.
 *
 * The split that matters to a person is `person/*` — nothing moves until they act — against the
 * rest, which is the crew working or the work being over.
 */
export const STAGES = {
  'person/answer': 'Awaiting answer',
  'person/review': 'Awaiting review',
  'person/blocked': 'Blocked',
  'person/failed': 'Failed',
  'working/queued': 'Queued',
  working: 'Working',
  ended: 'Ended',
}

/** The stage of one work record. */
export function workStage(work) {
  if (!work) return 'ended'
  if (work.attention && work.attention.question) return 'person/answer'
  switch (work.status) {
    case 'review':
      return 'person/review'
    case 'blocked':
      return 'person/blocked'
    case 'failed':
      return 'person/failed'
    case 'waiting':
      return 'person/answer'
    case 'queued':
      return 'working/queued'
    case 'running':
      return 'working'
    default:
      return 'ended'
  }
}

/** Whether a stage means a person has to act before the work can continue. */
export const needsPerson = (stage) => stage.startsWith('person/')

const findByName = (list, name, exceptId) =>
  list.find((item) => item.id !== exceptId && item.name.toLowerCase() === name.toLowerCase())

export class Crew {
  constructor(store, { settings, limits } = {}) {
    this.store = store
    /** @returns resolved settings each call so panel changes apply without a restart. */
    this.settings = settings || (() => ({}))
    this.limits = limits || {}
  }

  get state() {
    return this.store.state
  }

  // ---------------------------------------------------------------- members

  members({ includeArchived = false } = {}) {
    return this.state.members.filter((m) => includeArchived || !m.archived)
  }

  member(idOrName) {
    if (!idOrName) return undefined
    return this.state.members.find((m) => m.id === idOrName) || findByName(this.state.members, String(idOrName))
  }

  /** Create or update one member. Returns the stored record. */
  addMember(input) {
    const name = text(input.name)
    if (!name) throw new Error('A member needs a name')
    if (name.length > 60) throw new Error('A member name is limited to 60 characters')
    if (findByName(this.members({ includeArchived: true }), name)) throw new Error(`A member named "${name}" already exists`)
    const member = {
      id: id('mem'),
      name,
      role: clip(text(input.role) || 'Specialist', 80),
      brief: clip(text(input.brief), this.limits.promptMaxChars || 8000),
      groupId: input.groupId || '',
      provider: text(input.provider),
      model: text(input.model),
      reasoningEffort: text(input.reasoningEffort),
      cwd: text(input.cwd),
      prepare: clip(text(input.prepare), 4000),
      approval: '',
      createdAt: now(),
      updatedAt: now(),
    }
    this.store.update((s) => {
      s.members.push(member)
      Store.note(s, { kind: 'member/created', memberId: member.id, text: member.name }, this.settings().memory.activityMax)
    })
    return member
  }

  updateMember(memberId, patch) {
    const current = this.member(memberId)
    if (!current) throw new Error('No such member')
    const next = {}
    if (patch.name !== undefined) {
      const name = text(patch.name)
      if (!name) throw new Error('A member needs a name')
      if (findByName(this.members({ includeArchived: true }), name, current.id)) throw new Error(`A member named "${name}" already exists`)
      next.name = name
    }
    if (patch.role !== undefined) next.role = clip(text(patch.role) || 'Specialist', 80)
    if (patch.brief !== undefined) next.brief = clip(text(patch.brief), this.limits.promptMaxChars || 8000)
    if (patch.groupId !== undefined) next.groupId = patch.groupId && this.state.groups.some((g) => g.id === patch.groupId) ? patch.groupId : ''
    for (const key of ['provider', 'model', 'reasoningEffort', 'cwd']) {
      if (patch[key] !== undefined) next[key] = text(patch[key])
    }
    if (patch.prepare !== undefined) next.prepare = clip(text(patch.prepare), 4000)
    if (patch.approval !== undefined) {
      if (patch.approval && !['read-only', 'workspace-write', 'danger-full-access'].includes(patch.approval)) throw new Error('Unknown approval preset')
      next.approval = text(patch.approval)
    }
    next.updatedAt = now()
    this.store.update((s) => {
      const target = s.members.find((m) => m.id === current.id)
      Object.assign(target, next)
    })
    return this.member(current.id)
  }

  /** Archive a member; running work must be stopped first. */
  archiveMember(memberId) {
    const member = this.member(memberId)
    if (!member) throw new Error('No such member')
    const live = this.state.work.find((w) => w.memberId === member.id && (w.status === 'running' || w.status === 'queued'))
    if (live) throw new Error('Stop this member’s running work before archiving it')
    this.store.update((s) => {
      const target = s.members.find((m) => m.id === member.id)
      target.archived = true
      target.archivedAt = now()
    })
  }

  // ----------------------------------------------------------------- groups

  groups() {
    return this.state.groups
  }

  group(idOrName) {
    return this.state.groups.find((g) => g.id === idOrName) || findByName(this.state.groups, String(idOrName))
  }

  addGroup(input) {
    const name = text(input.name)
    if (!name) throw new Error('A group needs a name')
    if (findByName(this.state.groups, name)) throw new Error(`A group named "${name}" already exists`)
    const group = { id: id('grp'), name: clip(name, 60), brief: clip(text(input.brief), 2000), createdAt: now() }
    this.store.update((s) => {
      s.groups.push(group)
      Store.note(s, { kind: 'group/created', groupId: group.id, text: group.name }, this.settings().memory.activityMax)
    })
    return group
  }

  updateGroup(groupId, patch) {
    const group = this.group(groupId)
    if (!group) throw new Error('No such group')
    const next = {}
    if (patch.name !== undefined) {
      const name = text(patch.name)
      if (!name) throw new Error('A group needs a name')
      if (findByName(this.state.groups, name, group.id)) throw new Error(`A group named "${name}" already exists`)
      next.name = clip(name, 60)
    }
    if (patch.brief !== undefined) next.brief = clip(text(patch.brief), 2000)
    this.store.update((s) => Object.assign(s.groups.find((g) => g.id === group.id), next))
    return this.group(group.id)
  }

  removeGroup(groupId) {
    const group = this.group(groupId)
    if (!group) throw new Error('No such group')
    this.store.update((s) => {
      s.groups = s.groups.filter((g) => g.id !== group.id)
      for (const member of s.members) if (member.groupId === group.id) member.groupId = ''
    })
  }

  // ------------------------------------------------------------------- work

  work() {
    return this.state.work
  }

  workItem(workId) {
    return this.state.work.find((w) => w.id === workId)
  }

  /** The work a reusable member session is currently running, else the most recent one it ran. */
  workForSession(sessionId) {
    if (!sessionId) return undefined
    const rows = this.state.work.filter((w) => w.sessionId === sessionId)
    return rows.find((w) => w.status === 'running' || w.status === 'queued') || rows.at(-1)
  }

  createWork({ memberId, groupId = '', title, brief, by = 'lead', rerunOf = '' }) {
    const member = this.member(memberId)
    if (!member) throw new Error(`No such member: ${memberId}`)
    const subject = text(title) || clip(text(brief).split('\n')[0], 80) || 'Untitled work'
    const record = {
      id: id('wrk'),
      memberId: member.id,
      groupId: groupId || member.groupId || '',
      title: clip(subject, 120),
      brief: clip(text(brief), this.limits.workMaxChars || 20000),
      status: 'queued',
      by,
      sessionId: '',
      report: '',
      reportStatus: '',
      createdAt: now(),
      updatedAt: now(),
      startedAt: 0,
      endedAt: 0,
      supplements: [],
      attention: null,
      rerunOf,
    }
    this.store.update((s) => {
      s.work.push(record)
      Store.note(s, { kind: 'work/created', workId: record.id, memberId: member.id, text: record.title }, this.settings().memory.activityMax)
    })
    return record
  }

  /** Update one work record from a synchronous mutator; returns the fresh record. */
  updateWork(workId, mutator) {
    this.store.update((s) => {
      const target = s.work.find((w) => w.id === workId)
      if (target) mutator(target, s)
    })
    return this.workItem(workId)
  }

  setWorkStatus(workId, status, extra = {}) {
    if (!WORK_STATUSES.includes(status)) throw new Error(`Unknown status: ${status}`)
    return this.updateWork(workId, (w) => {
      w.status = status
      w.updatedAt = now()
      if (status === 'running' && !w.startedAt) w.startedAt = now()
      if (['done', 'failed', 'cancelled', 'blocked'].includes(status)) w.endedAt = now()
      Object.assign(w, extra)
      // An answer arrives with the next turn, so any status but `waiting` clears the question.
      if (status === 'running' || status === 'queued' || status === 'done') w.attention = null
      if (extra.question) w.attention = { question: clip(text(extra.question), 1000), at: now() }
      if (extra.question === '') w.attention = null
    })
  }

  /** Record the one question this work waits on, or clear it with an empty value. */
  setAttention(workId, question) {
    return this.updateWork(workId, (w) => {
      w.attention = text(question) ? { question: clip(text(question), 1000), at: now() } : null
      w.updatedAt = now()
      if (w.attention && !['done', 'failed', 'cancelled'].includes(w.status)) w.status = 'waiting'
    })
  }

  appendSupplement(workId, textValue) {
    const body = clip(text(textValue), 8000)
    if (!body) return this.workItem(workId)
    return this.updateWork(workId, (w) => {
      w.supplements.push({ at: now(), text: body })
      w.updatedAt = now()
      if (w.status === 'review') w.status = 'running'
    })
  }

  /** Keep only active statuses when deciding whether a member is busy. */
  busyMemberIds() {
    return new Set(this.state.work.filter((w) => w.status === 'running' || w.status === 'queued').map((w) => w.memberId))
  }

  // ------------------------------------------------------------ notes/skills

  note(memberId) {
    const entry = this.state.notes[memberId]
    return entry ? entry.text : ''
  }

  setNote(memberId, value) {
    if (!this.member(memberId)) throw new Error('No such member')
    const body = clip(text(value), this.settings().memory.notesMaxChars)
    this.store.update((s) => {
      s.notes[memberId] = { text: body, updatedAt: now() }
    })
    return body
  }

  skill(memberId) {
    const entry = this.state.skills[memberId]
    return entry ? entry.text : ''
  }

  setSkill(memberId, value) {
    if (!this.member(memberId)) throw new Error('No such member')
    const body = clip(text(value), this.settings().memory.skillsMaxChars)
    this.store.update((s) => {
      s.skills[memberId] = { text: body, updatedAt: now() }
    })
    return body
  }

  // ------------------------------------------------------------------ views

  /** Counts the Overview uses; one number per interesting state, no derived prose. */
  counts() {
    const work = this.state.work
    const stages = work.map(workStage)
    return {
      needsPerson: stages.filter(needsPerson).length,
      running: stages.filter((stage) => stage === 'working' || stage === 'working/queued').length,
      done: work.filter((w) => w.status === 'done').length,
      failed: work.filter((w) => w.status === 'failed').length,
      attention: work.filter((w) => w.attention && w.attention.question).length,
      members: this.members().length,
      groups: this.state.groups.length,
    }
  }

  /** The merged per-group feed: the group's members' latest work, newest first. */
  groupFeed(groupId, limit = 20) {
    return this.state.work
      .filter((w) => w.groupId === groupId)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, limit)
      .map((w) => ({ ...w, stage: workStage(w), memberName: this.member(w.memberId)?.name || 'Former member' }))
  }
}
