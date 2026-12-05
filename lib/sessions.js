/** DSH session wiring: the Lead conversation, member child sessions, prompts, reports and permissions. */
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { clip, slug } from './util.js'
import { executionVariables, prepareDirectory } from './prepare.js'

/**
 * The only tools a Lead may call. A Lead is a dispatcher: it hires a member, hands it a complete
 * brief and reports back. It has no shell, no editor, no file reader and no generic tool bridge,
 * because with any of those it inspects and does the work itself instead of delegating.
 */
export const LEAD_TOOLS = [
  'crew_members', 'crew_hire', 'crew_update', 'crew_dispatch', 'crew_say', 'crew_work', 'crew_note', 'crew_schedule',
  'skill', 'ask_user_question',
]

/**
 * Global tools a Lead keeps. `tools.restrict({ allow })` throws on a name it does not know as a
 * *global* tool, and the crew tools are registered on the agent's own scope (already exempt), so
 * only these may appear in the allow list. They are intersected with what the profile actually has.
 */
export const LEAD_GLOBAL_TOOLS = ['skill', 'ask_user_question']

/** Renders the Lead's system-prompt section; kept small on purpose (attention is the budget). */
export function leadSection({ crew, sessions }) {
  const lines = []
  const members = crew.members()
  const open = crew.state.work.filter((w) => ['queued', 'running', 'waiting', 'review', 'blocked'].includes(w.status))
  lines.push('[Crew]')
  lines.push('You are the Lead of a small crew. You do not do the work yourself: you hire the right member and dispatch it with a complete brief, then report back in a few sentences.')
  lines.push('You cannot inspect files, run commands or browse the web, and you should not try: reading the project is the member’s job, not yours. Turn the request into a brief that names the workspace, the exact outcome and how it will be checked, and dispatch it. If a detail genuinely cannot be guessed and the member cannot resolve it, ask the person one question.')
  const lead = sessions.settings().lead
  if (lead.persona) lines.push(`Your persona: ${lead.persona}`)
  if (lead.brief) lines.push(`Your standing brief: ${lead.brief}`)
  lines.push('')
  lines.push(members.length ? `Members (${members.length}):` : 'Members: none yet. Hire one with crew_hire when the user needs a specialist.')
  for (const m of members.slice(0, 40)) {
    const group = crew.group(m.groupId)?.name
    lines.push(`- ${m.name} (${m.role}${group ? `, ${group}` : ''})${m.brief ? `: ${clip(m.brief, 160)}` : ''}`)
  }
  lines.push('')
  if (open.length) {
    lines.push(`Open work (${open.length}):`)
    for (const w of open.slice(0, 20)) lines.push(`- ${crew.member(w.memberId)?.name || 'member'}: ${w.title} — ${w.status}`)
  } else {
    lines.push('Open work: none.')
  }
  lines.push('')
  try {
    lines.push(`Workspace: ${sessions.workspace()}`)
  } catch {
    /* no workspace yet */
  }
  const language = sessions.settings().language?.locale === 'ru' ? 'Russian' : 'English'
  const style = sessions.settings().report?.style || 'summary'
  const shape = style === 'detailed' ? 'a short paragraph per outcome' : style === 'quiet' ? 'one line' : 'two or three sentences'
  lines.push(`Write to the user in ${language}. A report is ${shape}.`)
  lines.push('Rules: dispatch only what the user asked for; one member per piece of work; never repeat the whole board.')
  return lines.join('\n')
}

/** The member's instructions. It is the only text a member gets from Crew. */
export function memberPrompt({ crew, member, work, dir, workspace = '', language = 'English' }) {
  const notes = crew.note(member.id)
  const skills = crew.skill(member.id)
  const elsewhere = workspace && workspace !== dir ? ` It was prepared from ${workspace}.` : ''
  const parts = [
    `You are ${member.name}, ${member.role} on the user's crew.`,
    `Your working directory is ${dir}.${elsewhere} Work there and stay inside it.`,
    member.brief ? `Your brief:\n${member.brief}` : '',
    notes ? `Standing notes about you and your work:\n${notes}` : '',
    skills ? `Skills handbook (practices you follow):\n${skills}` : '',
    '',
    `Work: ${work.title}`,
    work.brief,
    '',
    `Finish with a short report in ${language} and call the crew_report tool once, with a one-paragraph summary and status "done", "blocked" or "waiting".`,
    'Use "waiting" only for a decision that is genuinely the person\'s to make, and then put that one question in the question field, in a single sentence. Never list several questions and never ask for permission to do what the brief already allows.',
  ]
  return parts.filter((p) => p !== '').join('\n\n')
}

export class Sessions {
  /**
   * @param {object} deps
   * @param {import('@deepseek-ai/cordis').Context} deps.ctx
   * @param {object} deps.config plugin Config (stateDir, leadPreset, memberPreset, subagentProvider)
   * @param {import('./store.js').Store} deps.store
   * @param {import('./crew.js').Crew} deps.crew
   */
  constructor({ ctx, config, store, crew, log }) {
    this.ctx = ctx
    this.config = config
    this.store = store
    this.crew = crew
    this.log = log
    this.leadAgent = undefined
    /** @type {Map<string, Promise<unknown>>} active dispatches by work id */
    this.active = new Map()
    this.decorated = new Set()
    this.disposers = new Map()
    this.toolsFactory = undefined
  }

  /** Install listeners; call once from `apply`. */
  install() {
    // A failure recorded by an earlier process describes a build that is no longer running. Decoration
    // re-records anything still broken, so carrying the old record forward would only mislead the panel.
    if (this.store.state.lastError) {
      const where = this.store.state.lastError.where
      this.log?.info?.(`crew: clearing the previous process's recorded failure (${where})`)
      this.store.update((s) => {
        s.lastError = null
      })
    }
    const created = this.ctx.on('agent/created', ({ agent }) => this.decorate(agent))
    const disposed = this.ctx.on('agent/disposed', ({ agent }) => this.release(agent))
    const events = this.ctx.on('session/event', (session, event) => this.onSessionEvent(session, event))
    // DSH's Web UI selects its default preset when a blank Session is opened, which would
    // silently turn the Lead back into a standard chat. Put ours back while it still can.
    const presets = this.ctx.inject(['agentPresets'], (child) => {
      child.on('agent-preset/selected', (sessionId, preset) => {
        const agent = this.ctx.agents.get(sessionId)
        if (agent && this.isLead(agent) && preset !== this.config.leadPreset) {
          this.selectPreset(agent)
        }
      })
    })
    return () => {
      created?.()
      disposed?.()
      events?.()
      try {
        presets?.()
      } catch {
        /* best effort */
      }
    }
  }

  /**
   * Select the Lead preset for an agent, before its first turn when DSH still allows it.
   * The header keeps the creation-time preset, so it cannot be used to detect a live reset;
   * selecting the effective preset again appends nothing, so this is safe to call always.
   */
  selectPreset(agent) {
    try {
      const presets = this.ctx.get('agentPresets')
      if (presets && agent) presets.select(agent, this.config.leadPreset).catch(() => undefined)
    } catch {
      /* a profile without the preset registry */
    }
  }

  settings() {
    return this.storeSettings ? this.storeSettings() : {}
  }

  /**
   * The directory the Lead conversation starts in: the most recently active live Session's
   * workspace (the person is looking at it), then a configured or process fallback.
   */
  workspace() {
    if (process.env.DSH_CREW_CWD) return process.env.DSH_CREW_CWD
    try {
      const list = this.ctx.get('sessions')?.list?.() || []
      const rows = list
        .map((session) => ({ cwd: session?.header?.cwd, at: session?.header?.createdAt || 0 }))
        .filter((row) => typeof row.cwd === 'string' && row.cwd)
        .sort((a, b) => b.at - a.at)
      if (rows.length) return rows[0].cwd
    } catch {
      /* fall through */
    }
    try {
      const fallback = this.ctx.get('workingDirectory')?.defaultDirectory
      if (fallback) return fallback
    } catch {
      /* fall through */
    }
    return process.cwd()
  }

  /** Resolve the Lead agent, creating its session on first use. `refresh` revalidates a cached one. */
  async ensureLead({ refresh = false } = {}) {
    if (refresh) this.leadAgent = undefined
    if (this.leadAgent) return this.leadAgent
    const state = this.store.state
    let sessionId = state.lead.sessionId
    const expectedPreset = state.lead.agentPreset || this.config.leadPreset
    if (sessionId) {
      const resolved = await this.ctx.sessionController.resolveAgent(sessionId)
      // Keep the stored conversation only when it is still a Lead the person can open: unarchived,
      // accounted to a Workspace, and created under the Lead preset. An archived or unassigned
      // session resolves fine but cannot be opened from the panel, so it must be replaced.
      if (
        !('error' in resolved) &&
        resolved.agent &&
        resolved.agent.session.header.agentPreset === expectedPreset &&
        this.reusable(sessionId)
      ) {
        this.leadAgent = resolved.agent
        this.selectPreset(resolved.agent)
        this.decorate(resolved.agent)
        return resolved.agent
      }
    }
    const created = await this.createLeadSession()
    sessionId = created.sessionId
    if (state.lead.sessionId !== sessionId || state.lead.agentPreset !== (created.agentPreset || '')) {
      await this.store.update((s) => {
        s.lead.sessionId = sessionId
        s.lead.agentPreset = created.agentPreset || ''
      })
    }
    const resolved = await this.ctx.sessionController.resolveAgent(sessionId)
    if ('error' in resolved) throw new Error(`The Lead session could not start: ${resolved.error?.message || 'unknown reason'}`)
    this.leadAgent = resolved.agent
    this.selectPreset(resolved.agent)
    this.decorate(resolved.agent)
    try {
      await this.ctx.sessionController.rename({ sessionId, title: 'Crew Lead' })
    } catch (error) {
      this.log?.warn?.(`crew: could not title the Lead session: ${String(error)}`)
    }
    return resolved.agent
  }

  /** Make sure the Workspace accounts for the session, so it can be opened from the panel. */
  async attach(workspaceId, sessionId) {
    try {
      const workspace = this.ctx.get('workspaceRegistry')?.get(workspaceId)
      if (workspace && !workspace.sessionIds.includes(sessionId)) await workspace.attachSession(sessionId)
    } catch (error) {
      this.log?.warn?.(`crew: could not attach the Lead to its workspace: ${String(error)}`)
    }
  }

  /** The workspace of the most recently active Session, which is the one the person is looking at. */
  async recentWorkspace() {
    try {
      const page = await this.ctx.sessionController.list({})
      const rows = (page?.items || [])
        .filter((summary) => typeof summary.cwd === 'string' && summary.cwd)
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      if (rows.length) return rows[0].cwd
    } catch {
      /* fall through */
    }
    return this.workspace()
  }

  /**
   * Create the Lead conversation inside a real Workspace so DSH can list and open it.
   * A session created without a Workspace is treated as unassigned and opening it falls
   * through to the "choose workspace" flow, creating a different session.
   */
  async createLeadSession() {
    const ctx = this.ctx
    const cwd = await this.recentWorkspace()
    let workspaceId = ''
    try {
      const registry = ctx.get('workspaceRegistry')
      if (registry) {
        const existing = await registry.resolveByPath(cwd)
        workspaceId = existing?.id || (await registry.create(cwd))?.id || ''
      }
    } catch (error) {
      this.log?.warn?.(`crew: could not resolve a workspace for the Lead: ${String(error)}`)
    }
    if (!workspaceId) throw new Error(`Crew could not register the workspace ${cwd}; set DSH_CREW_CWD to a directory DSH already has open`)
    for (let attempt = 0; attempt < 2; attempt++) {
      const sessionId = `session-${randomUUID()}`
      try {
        const created = await ctx.sessionController.create({ sessionId, workspaceId, agentPreset: this.config.leadPreset })
        await this.attach(workspaceId, created.sessionId)
        return { ...created, agentPreset: created.agentPreset || this.config.leadPreset }
      } catch (error) {
        this.log?.warn?.(`crew: the ${this.config.leadPreset} preset is unavailable (${String(error?.message || error)}); falling back to standard`)
        try {
          const created = await ctx.sessionController.create({ sessionId, workspaceId, agentPreset: 'standard' })
          await this.attach(workspaceId, created.sessionId)
          return { ...created, agentPreset: created.agentPreset || 'standard' }
        } catch (fallbackError) {
          if (attempt === 1) throw fallbackError
        }
      }
    }
    throw new Error('The Lead session could not be created')
  }

  /**
   * Whether a session is a Lead: the one the panel opens, or any session created under the Lead
   * preset. Decoration keys on this so a Lead created from the preset picker still gets its tools.
   */
  isLead(agent) {
    if (!agent?.id) return false
    if (agent.id === this.store.state.lead.sessionId) return true
    return agent.session?.header?.agentPreset === this.config.leadPreset
  }

  /**
   * A member is a depth-1 child of the Lead: the only sessions Crew dispatches work to. Keying on
   * the session header rather than the work record matters — the child exists and takes its first
   * turn before `startActivation` returns, so a work-keyed check would decorate it one request late
   * and the first request would lack `crew_report`.
   */
  isMemberSession(agent) {
    const header = agent?.session?.header
    if (!header || header.origin !== 'subagent' || header.delegationDepth !== 1) return false
    const leadId = this.store.state.lead.sessionId
    return !leadId || !header.parentSession || header.parentSession === leadId
  }

  /**
   * A stored Lead is usable only while it is unarchived and still accounted to a Workspace.
   * An archived session, or one whose Workspace was deleted, resolves fine but opens as an
   * unassigned chat — which is how the panel ended up in a different, undecorated session.
   */
  reusable(sessionId) {
    try {
      const registry = this.ctx.get('workspaceRegistry')
      if (!registry) return true
      if (registry.archivedSessionIds.includes(sessionId)) return false
      return registry.list().some((workspace) => workspace.sessionIds.includes(sessionId))
    } catch {
      return true
    }
  }

  /** Register per-agent tools and prompt sections exactly once. */
  decorate(agent) {
    if (!agent || this.decorated.has(agent)) return
    let lead = false
    let member = false
    try {
      lead = this.isLead(agent)
      member = !lead && this.isMemberSession(agent)
    } catch {
      return
    }
    if (!lead && !member) return
    if (this.decorated.has(agent)) {
      // The approval policy can depend on a work record written after the child was created.
      if (member) {
        try {
          this.applyApproval(agent)
          if (this.store.state.lastError?.where === 'approval') {
            this.store.update((s) => {
              s.lastError = null
            })
          }
        } catch (error) {
          this.log?.warn?.(`crew: could not set approval: ${String(error)}`)
        }
      }
      return
    }
    const disposers = []
    /**
     * Record the first failure. The record is per step name: the panel shows the latest problem, and a
     * later success of that same step clears it, so a stale failure cannot outlive its cause.
     */
    const fail = (where, error) => {
      const message = String(error?.message || error)
      this.log?.warn?.(`crew: ${where}: ${message}`)
      try {
        this.store.update((s) => {
          s.lastError = { at: Date.now(), where, message: message.slice(0, 500) }
        })
      } catch {
        /* best effort */
      }
    }
    const settle = (where) => {
      if (this.store.state.lastError?.where !== where) return
      try {
        this.store.update((s) => {
          s.lastError = null
        })
      } catch {
        /* best effort */
      }
    }
    const step = (where, fn) => {
      try {
        const value = fn()
        settle(where)
        if (value) disposers.push(value)
      } catch (error) {
        fail(where, error)
      }
    }
    if (lead) {
      let tools = []
      try {
        tools = this.toolsFactory?.(agent) || []
      } catch (error) {
        fail('tools factory', error)
      }
      for (const tool of tools) step(`register ${tool.name}`, () => agent.ctx.tools.register(tool))
      // The agent-scope registrations above are exempt from restriction; trim every global tool
      // that is not named here, so the profile's shell, editor and MCP tools never reach the Lead.
      // An allow list may name only tools known to the scope chain, so drop names the profile lacks.
      let allow = [...LEAD_GLOBAL_TOOLS]
      while (allow.length) {
        const attempt = allow
        try {
          disposers.push(agent.ctx.tools.restrict({ allow: attempt }))
          allow = []
          break
        } catch (error) {
          const unknown = [...String(error?.message || '').matchAll(/"([^"]+)"/g)].map((match) => match[1])
          const next = attempt.filter((name) => !unknown.includes(name))
          if (next.length === attempt.length) {
            fail('restrict', error)
            allow = []
            break
          }
          allow = next
        }
      }
      step('guard', () =>
        agent.ctx.tools.guard((execution) =>
          LEAD_TOOLS.includes(execution.name) ? undefined : 'Crew: the Lead hires and dispatches; dispatch this work to a member instead of using this tool.',
        ),
      )
      step('prompt', () =>
        agent.ctx.systemPrompt.section({
          name: 'crew',
          order: 90,
          // Be the whole prompt: otherwise every connected plugin (Kartta, REA, Mnemon, …)
          // describes tools the Lead no longer has, and the model tries them anyway.
          complete: true,
          text: () => leadSection({ crew: this.crew, sessions: this }),
        }),
      )
    } else {
      step('report tool', () => agent.ctx.tools.register(this.reportTool(agent)))
      try {
        this.applyApproval(agent)
        settle('approval')
      } catch (error) {
        fail('approval', error)
      }
    }
    this.decorated.add(agent)
    this.disposers.set(agent.id, disposers)
  }

  /** Apply the member's permission preset (approval policy + sandbox) to its session. */
  applyApproval(agent) {
    const work = this.crew.workForSession(agent.id)
    const member = work ? this.crew.member(work.memberId) : undefined
    if (!member) return
    const preset = member.approval || this.settings().approvals?.default || 'workspace-write'
    const service = this.ctx.get('permissionPresets')
    if (!service) return
    service.set(agent.session, preset)
  }

  release(agent) {
    const list = this.disposers.get(agent.id)
    if (!list) return
    this.disposers.delete(agent.id)
    this.decorated.delete(agent)
    for (const dispose of list.reverse()) {
      try {
        dispose()
      } catch {
        /* best effort */
      }
    }
  }

  dispose() {
    for (const agentId of [...this.disposers.keys()]) {
      this.release({ id: agentId })
    }
  }

  /** The tool a member calls to report its outcome. It resolves the current work at call time. */
  reportTool(agent) {
    return {
      name: 'crew_report',
      description: 'Report the outcome of this piece of work to the Lead. Call once, at the end.',
      parameters: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['done', 'blocked', 'waiting'], description: 'done: the work is complete; blocked: cannot continue; waiting: needs a decision from the user.' },
          summary: { type: 'string', description: 'One short paragraph a person can read without opening the session.' },
          question: { type: 'string', description: 'Only when status is waiting: the one concrete question a person must answer, in a single sentence. Not a list.' },
        },
        required: ['status', 'summary'],
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
      },
      execute: async (args) => {
        const target = this.crew.workForSession(agent.id)
        if (!target) return { ok: false, error: 'work-not-found' }
        const summary = clip(String(args?.summary || ''), 4000)
        const status = ['done', 'blocked', 'waiting'].includes(args?.status) ? args.status : 'done'
        const question = status === 'waiting' ? clip(String(args?.question || ''), 1000) : ''
        this.crew.setWorkStatus(target.id, status, { report: summary, reportStatus: status, question })
        this.pump()
        return { ok: true, workId: target.id, status, question: question || undefined }
      },
    }
  }

  /** Read the last assistant text from a session's log. */
  lastAssistant(session) {
    try {
      const messages = session.deriveMessages()
      for (let i = messages.length - 1; i >= 0; i--) {
        const message = messages[i]
        if (message.role !== 'assistant' || !Array.isArray(message.content)) continue
        const text = message.content
          .filter((block) => block?.type === 'text')
          .map((block) => block.text)
          .join('\n')
          .trim()
        if (text) return text
      }
    } catch {
      /* ignore */
    }
    return ''
  }

  onSessionEvent(session, event) {
    if (!event || event.type !== 'turn/end') return
    const work = this.crew.workForSession(session.id)
    if (!work) return
    if (event.data?.reason?.kind !== 'completed') return
    // A report tool call already settled the record; otherwise keep the final answer so nothing is lost.
    if (work.status !== 'running' && work.status !== 'queued') return
    const summary = this.lastAssistant(session)
    this.crew.setWorkStatus(work.id, 'review', { report: clip(summary, 4000), reportStatus: 'review' })
    this.pump()
  }

  /** Directory for one member, honoring the isolation setting. */
  memberDir(member) {
    const iso = this.settings().isolation || { mode: 'isolated', root: '' }
    if (member.cwd) return member.cwd
    if (iso.mode === 'shared') return this.workspace()
    const base = iso.root ? iso.root : join(this.config.stateDir, 'work')
    return join(base, `${slug(member.name, 'member')}-${member.id.slice(-4)}`)
  }

  /** Start or continue one piece of work. Returns at once; the work record carries the state. */
  dispatch(workId) {
    const existing = this.active.get(workId)
    if (existing) return existing
    const run = this.#dispatch(workId).finally(() => {
      this.active.delete(workId)
    })
    this.active.set(workId, run)
    return run
  }

  async #dispatch(workId) {
    let work = this.crew.workItem(workId)
    if (!work) throw new Error('No such work')
    if (['done', 'cancelled', 'failed'].includes(work.status)) return work
    const member = this.crew.member(work.memberId)
    if (!member) {
      this.crew.setWorkStatus(workId, 'failed', { report: 'The member no longer exists.' })
      return this.crew.workItem(workId)
    }
    const running = this.crew.state.work.filter((w) => w.status === 'running').length
    const max = this.settings().delegation?.maxParallel || 4
    if (running >= max && work.status !== 'running') {
      if (work.status !== 'queued') {
        this.crew.updateWork(workId, (w) => {
          w.status = 'queued'
          w.updatedAt = Date.now()
        })
      }
      return this.crew.workItem(workId)
    }
    const lead = await this.ensureLead()
    // ensureLead awaited, so another queued dispatch may have taken the last slot.
    if (this.crew.state.work.filter((w) => w.status === 'running').length >= max && work.status !== 'running') {
      return this.crew.workItem(workId)
    }
    const dir = this.memberDir(member)
    this.crew.setWorkStatus(workId, 'running')
    work = this.crew.workItem(workId)
    const prepared = await this.prepare(member, dir, work)
    if (!prepared.ok) {
      this.crew.setWorkStatus(workId, 'failed', {
        report: `The member's directory could not be prepared.\n\n${clip(prepared.output, 3000)}`,
      })
      this.pump()
      return this.crew.workItem(workId)
    }
    const language = this.settings().language?.locale === 'ru' ? 'Russian' : 'English'
    const prompt = memberPrompt({ crew: this.crew, member, work, dir, workspace: this.workspace(), language })
    const signal = AbortSignal.timeout(45 * 60 * 1000)
    const agentOptions = this.agentOptions(member)
    // One durable session per member: reuse the last session that member ran, and send only
    // the new material (the supplement, or the new brief) rather than replaying the first one.
    const sessionId = work.sessionId || this.memberSession(member.id)
    if (sessionId) {
      const followUp = work.supplements.at(-1)?.text || prompt
      try {
        const live = this.ctx.agents.get(sessionId)
        if (live) this.applyApproval(live)
        await this.ctx.subagents.sendMessage(lead, sessionId, [{ type: 'text', text: followUp }], { signal })
        this.crew.updateWork(workId, (w) => {
          w.sessionId = sessionId
        })
        return this.crew.workItem(workId)
      } catch {
        /* the old session is gone; start a fresh one below */
      }
    }
    let activation
    try {
      activation = await this.ctx.subagents.startActivation({
        provider: this.config.subagentProvider || 'spawn',
        label: member.name,
        name: `${slug(member.name, 'member')}-${work.id.slice(-4)}`,
        prompt: [{ type: 'text', text: prompt }],
        parent: lead,
        cwd: dir,
        agentPreset: this.config.memberPreset,
        agentOptions,
        delivery: 'parent',
        signal,
      })
    } catch (error) {
      this.crew.setWorkStatus(workId, 'failed', { report: `Could not start the session: ${String(error?.message || error)}` })
      return this.crew.workItem(workId)
    }
    const childId = activation.childId
    this.crew.updateWork(workId, (w) => {
      w.sessionId = childId
    })
    // The agent may have been created before the work knew its session; decorate it now that it does.
    const live = this.ctx.agents.get(childId)
    if (live) this.decorate(live)
    // Settle from the session's own last message if the turn ended without crew_report or an event we saw.
    Promise.resolve(activation.result)
      .then((result) => {
        const current = this.crew.workItem(workId)
        if (!current || (current.status !== 'running' && current.status !== 'queued')) return
        if (result?.stopReason === 'error') {
          this.crew.setWorkStatus(workId, 'failed', { report: clip(result.diagnostic || 'The member session failed.', 4000) })
          this.pump()
          return
        }
        const agent = this.ctx.agents.get(childId)
        const text = agent ? this.lastAssistant(agent.session) : ''
        this.crew.setWorkStatus(workId, 'review', { report: clip(text || 'Finished.', 4000), reportStatus: 'review' })
        this.pump()
      })
      .catch(() => {
        /* turn/end or crew_report will settle it */
      })
    return this.crew.workItem(workId)
  }

  /**
   * Make the member's directory usable, once, with the configured prepare command. An empty
   * directory is the reason a member otherwise works outside its isolation.
   */
  async prepare(member, dir, work) {
    const settings = this.settings()
    const iso = settings.isolation || {}
    const root = iso.root || join(this.config.stateDir, 'work')
    const command = member.prepare || iso.prepare || ''
    const env = { ...process.env, ...executionVariables({ dir, member, workspace: this.workspace(), root, work }) }
    return prepareDirectory({ dir, command, env, log: this.log })
  }

  /** The last durable session this member ran, if any. */
  memberSession(memberId) {
    const rows = this.crew.state.work.filter((w) => w.memberId === memberId && w.sessionId)
    return rows.length ? rows.at(-1).sessionId : ''
  }

  agentOptions(member) {
    const settings = this.settings()
    const provider = member.provider || settings.models?.provider || ''
    const model = member.model || settings.models?.model || ''
    if (!provider || !model) return undefined
    const reasoningEffort = member.reasoningEffort || settings.models?.reasoningEffort || ''
    return { provider, model, ...(reasoningEffort ? { reasoningEffort } : {}) }
  }

  /** Start queued work while parallel slots exist. */
  pump() {
    const max = this.settings().delegation?.maxParallel || 4
    const running = () => this.crew.state.work.filter((w) => w.status === 'running').length
    for (const work of this.crew.state.work.filter((w) => w.status === 'queued')) {
      if (running() >= max) break
      this.dispatch(work.id).catch(() => undefined)
    }
  }

  /** Send the user's message to a member's live session, or fail clearly. */
  async message(memberId, body) {
    const member = this.crew.member(memberId)
    if (!member) throw new Error('No such member')
    const lead = await this.ensureLead()
    const work = this.crew.state.work.filter((w) => w.memberId === memberId && w.sessionId).at(-1)
    const sessionId = work?.sessionId
    if (!sessionId) throw new Error('This member has no session yet; dispatch a piece of work first')
    const signal = AbortSignal.timeout(10 * 60 * 1000)
    await this.ctx.subagents.sendMessage(lead, sessionId, [{ type: 'text', text: clip(body, 8000) }], { signal })
    // A message reopens settled work: the member is working again on the same request.
    if (work && work.status !== 'running' && work.status !== 'queued') {
      this.crew.updateWork(work.id, (w) => {
        w.status = 'running'
        w.updatedAt = Date.now()
        w.endedAt = 0
      })
    }
  }

  /**
   * Answer the one question a piece of work is waiting on. The answer is the next message the
   * member reads, and the work goes back to running with no question outstanding.
   */
  async answer(workId, body) {
    const work = this.crew.workItem(workId)
    if (!work) throw new Error('No such work')
    const member = this.crew.member(work.memberId)
    if (!member) throw new Error('The member no longer exists')
    const reply = clip(text(body), 8000)
    if (!reply) throw new Error('An answer needs text')
    await this.message(member.id, reply)
    this.crew.updateWork(workId, (w) => {
      w.attention = null
      w.status = 'running'
      w.updatedAt = Date.now()
      w.endedAt = 0
    })
    return this.crew.workItem(workId)
  }

  /** Interrupt a member's running turn. */
  stop(workId) {
    const work = this.crew.workItem(workId)
    if (!work) throw new Error('No such work')
    if (work.sessionId) this.ctx.subagents.interrupt(work.sessionId, { kind: 'user' })
    this.crew.setWorkStatus(workId, 'cancelled', { report: 'Stopped by you.' })
    this.pump()
  }
}
