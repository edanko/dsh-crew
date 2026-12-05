/**
 * Decoration test against a faithful fake of the real Tools service contract.
 *
 * The bug this pins down: `tools.restrict({ allow })` throws when `allow` names a tool the scope
 * chain does not know. Crew's own tools are registered on `agent.ctx`, so they are exempt and must
 * never be named. Naming them threw inside decoration, and the catch then disposed the Lead's
 * prompt *and* its tools — leaving a session titled "Crew Lead" with 303 profile tools and no
 * `[Crew]`. The fake below reproduces those rules exactly, so the mistake fails here instead.
 */
import assert from 'node:assert/strict'
import { Sessions, LEAD_TOOLS, LEAD_GLOBAL_TOOLS } from '../lib/sessions.js'
import { resolveSettings } from '../lib/settings.js'

const PRESET = 'dsh-crew-lead'
/** Global tools the profile actually exposes in this scenario. */
const GLOBALS = new Set([
  'skill', 'ask_user_question', 'bash', 'read', 'grep', 'glob', 'write', 'edit', 'tool_call',
  'mcp__kartta__grep', 'mcp__kartta__index_stats', 'mcp__rea__capture_process_scenario', 'todo_write', 'web_search',
])

/** A stand-in with the real rules: own registrations are exempt from restriction, `allow` may name
 *  only tools known to the scope chain, and a guard runs at execution time. */
function fakeTools({ failRestrict = false } = {}) {
  const own = new Map()
  const restrictions = []
  const guards = []
  const calls = []
  return {
    calls,
    restrictions,
    guards,
    own,
    register(tool) {
      if (own.has(tool.name)) throw new Error(`duplicate tool ${tool.name}`)
      own.set(tool.name, tool)
      return () => own.delete(tool.name)
    },
    restrict(filter) {
      if (!filter.allow && !filter.deny) throw new Error('tools.restrict({}) is a no-op')
      // Scope-chain knowledge: globals plus own registrations.
      const known = new Set([...GLOBALS, ...own.keys()])
      const named = [...(filter.allow || []), ...(filter.deny || [])]
      for (const name of named) {
        if (name.startsWith('crew_')) throw new Error(`tools.restrict() names an agent-scope tool "${name}"`)
      }
      const unknown = [...(filter.allow || [])].filter((name) => !known.has(name))
      if (unknown.length) {
        throw new Error(`tools.restrict() names unknown global tool${unknown.length > 1 ? 's' : ''} ${unknown.map((n) => `"${n}"`).join(', ')}; known global tools: ${[...GLOBALS].sort().join(', ')}`)
      }
      if (failRestrict) throw new Error('tools.restrict() exploded')
      const compiled = { allow: filter.allow ? new Set(filter.allow) : undefined, deny: filter.deny ? new Set(filter.deny) : undefined }
      restrictions.push(compiled)
      return () => restrictions.splice(restrictions.indexOf(compiled), 1)
    },
    guard(fn) {
      guards.push(fn)
      return () => guards.splice(guards.indexOf(fn), 1)
    },
    /** What the model would see: globals not removed by a restriction, plus own tools. */
    visible() {
      const allowed = restrictions.reduce((set, r) => (r.allow ? new Set([...set].filter((n) => r.allow.has(n))) : set), new Set(GLOBALS))
      return [...allowed, ...own.keys()]
    },
    /** Whether a call would run: restrictions hide it, guards deny it. */
    canExecute(name) {
      if (!this.visible().includes(name)) return { ok: false, why: 'not visible' }
      for (const guard of guards) {
        const denial = guard({ name })
        if (denial) return { ok: false, why: typeof denial === 'string' ? denial : denial.reason }
      }
      return { ok: true }
    },
  }
}

function fakeAgent({ id = 'session-lead', preset = PRESET, tools = fakeTools(), header = {} } = {}) {
  const sections = []
  return {
    id,
    session: { id, header: { agentPreset: preset, ...header }, deriveMessages: () => [] },
    ctx: {
      tools,
      systemPrompt: {
        section(section) {
          if (sections.some((s) => s.name === section.name)) throw new Error(`duplicate section ${section.name}`)
          sections.push(section)
          return () => sections.splice(sections.indexOf(section), 1)
        },
      },
    },
    sections,
    tools,
  }
}

function harness({ state = { lead: { sessionId: '' }, settings: {}, work: [] }, tools } = {}) {
  const store = {
    state,
    update(mutator) {
      const draft = structuredClone(this.state)
      mutator(draft)
      this.state = draft
      return draft
    },
  }
  const errors = []
  const ctx = {
    get: () => undefined,
    on: () => () => {},
    inject: () => () => {},
    agents: { get: () => undefined },
  }
  const crew = { state, workForSession: () => undefined, member: () => undefined, note: () => '', skill: () => '', group: () => undefined, members: () => [] }
  const sessions = new Sessions({ ctx, config: { stateDir: '/tmp', leadPreset: PRESET, memberPreset: 'standard', subagentProvider: 'spawn' }, store, crew, log: { warn: (m) => errors.push(m) } })
  sessions.storeSettings = () => resolveSettings(store.state.settings)
  sessions.toolsFactory = () => [
    { name: 'crew_dispatch', description: 'd', parameters: {}, output: { schema: {}, render: () => [] }, execute: async () => ({}) },
    { name: 'crew_members', description: 'd', parameters: {}, output: { schema: {}, render: () => [] }, execute: async () => ({}) },
  ]
  return { sessions, store, errors, tools }
}

// --- A Lead is decorated completely: prompt, crew tools, restriction and guard. ---------------
{
  const tools = fakeTools()
  const { sessions, store, errors } = harness({ tools })
  const lead = fakeAgent({ tools })
  store.state.lead.sessionId = lead.id
  sessions.decorate(lead)

  assert.deepEqual(errors, [], 'decoration must not log an error')
  assert.equal(store.state.lastError, undefined, 'no failure is recorded')
  assert.ok(lead.tools.own.has('crew_dispatch'), 'crew tools are registered on the agent scope')
  assert.ok(lead.tools.own.has('crew_members'))
  assert.equal(lead.sections.length, 1, 'exactly one prompt section')
  assert.equal(lead.sections[0].name, 'crew')
  assert.equal(lead.sections[0].complete, true, 'the section is the whole prompt')
  assert.match(lead.sections[0].text(), /\[Crew\]/)
  assert.equal(lead.tools.restrictions.length, 1, 'one restriction')
  const allow = lead.tools.restrictions[0].allow
  assert.deepEqual([...allow].sort(), [...LEAD_GLOBAL_TOOLS].sort(), 'only global tools are named')

  // What the model can actually use.
  const visible = lead.tools.visible()
  assert.ok(visible.includes('crew_dispatch'))
  for (const hidden of ['bash', 'read', 'write', 'edit', 'tool_call', 'mcp__kartta__grep']) {
    assert.ok(!visible.includes(hidden), `${hidden} must not be visible to the Lead`)
  }
  assert.equal(lead.tools.canExecute('crew_dispatch').ok, true)
  assert.match(lead.tools.canExecute('mcp__kartta__grep').why, /dispatch|not visible/)
  assert.match(lead.tools.canExecute('bash').why, /dispatch|not visible/)
}

// --- The old mistake fails loudly instead of silently emptying the Lead. ----------------------
{
  const tools = fakeTools()
  assert.throws(() => tools.restrict({ allow: [...LEAD_TOOLS] }), /agent-scope tool "crew_/)
}

// --- A profile without one of our globals: drop it, keep decorating. -------------------------
{
  const tools = fakeTools()
  const only = new Set(['skill'])
  const fake = {
    ...tools,
    restrict(filter) {
      const unknown = (filter.allow || []).filter((name) => !only.has(name) && !name.startsWith('crew_'))
      if (unknown.length) throw new Error(`tools.restrict() names unknown global tool ${unknown.map((n) => `"${n}"`).join(', ')}`)
      return tools.restrict(filter)
    },
  }
  const { sessions, store, errors } = harness({ tools: fake })
  const lead = fakeAgent({ tools: fake })
  store.state.lead.sessionId = lead.id
  sessions.decorate(lead)
  assert.deepEqual(errors, [], 'a missing global is dropped, not fatal')
  assert.deepEqual([...fake.restrictions.at(-1).allow], ['skill'])
  assert.equal(lead.sections.length, 1, 'the prompt survives')
  assert.ok(fake.own.has('crew_dispatch'), 'the tools survive')
}

// --- A restriction that cannot be fixed is recorded, and the Lead keeps its prompt and tools. -
{
  const tools = fakeTools({ failRestrict: true })
  const { sessions, store, errors } = harness({ tools })
  const lead = fakeAgent({ tools })
  store.state.lead.sessionId = lead.id
  sessions.decorate(lead)
  assert.equal(errors.length, 1)
  assert.match(store.state.lastError.where, /restrict/)
  assert.equal(lead.sections.length, 1, 'prompt still installed')
  assert.ok(lead.tools.own.has('crew_dispatch'), 'tools still installed')
  assert.equal(lead.tools.guards.length, 1, 'guard still narrows execution')
  assert.match(lead.tools.canExecute('mcp__kartta__grep').why, /dispatch/)
}

// --- A member session gets its report tool, not the Lead's prompt. ---------------------------
{
  const { sessions, store } = harness()
  const work = { id: 'wrk_1', memberId: 'mem_1', status: 'running', sessionId: 'session-m' }
  sessions.crew.state = { ...store.state, work: [work] }
  sessions.crew.workForSession = (id) => (id === 'session-m' ? work : undefined)
  sessions.crew.member = () => ({ id: 'mem_1', name: 'Scout', approval: '' })
  const member = fakeAgent({ id: 'session-m', preset: 'standard', header: { origin: 'subagent', delegationDepth: 1, parentSession: 'session-lead' } })
  sessions.decorate(member)
  assert.ok(member.tools.own.has('crew_report'), 'members report through their own tool')
  assert.equal(member.sections.length, 0, 'members get no Crew prompt section')
  assert.equal(member.tools.restrictions.length, 0, 'members are not restricted')
}

console.log('decoration: ok')

// --- A member's approval policy is applied through the permission service. -------------------
{
  const { sessions, store } = harness()
  const work = { id: 'wrk_a', memberId: 'mem_a', status: 'running', sessionId: 'session-approval' }
  const applied = []
  sessions.ctx.get = (name) => (name === 'permissionPresets' ? { set: (session, preset) => applied.push([session.id, preset]) } : undefined)
  sessions.crew.workForSession = (id) => (id === 'session-approval' ? work : undefined)
  sessions.crew.member = () => ({ id: 'mem_a', name: 'Scout', approval: 'danger-full-access' })
  const member = fakeAgent({ id: 'session-approval', preset: 'standard', header: { origin: 'subagent', delegationDepth: 1 } })
  sessions.decorate(member)
  assert.deepEqual(applied, [['session-approval', 'danger-full-access']], 'the member preset is applied')
  assert.ok(member.tools.own.has('crew_report'))
  // A member without an override falls back to the default from settings.
  applied.length = 0
  sessions.decorated.clear()
  sessions.crew.member = () => ({ id: 'mem_a', name: 'Scout', approval: '' })
  sessions.decorate(fakeAgent({ id: 'session-approval', preset: 'standard', header: { origin: 'subagent', delegationDepth: 1 } }))
  assert.deepEqual(applied, [['session-approval', 'workspace-write']])
}

// --- A dispatched child is decorated at creation, before its work record exists. --------------
// The child takes its first turn before `startActivation` returns, so a work-keyed check would
// register `crew_report` one request too late.
{
  const { sessions, store } = harness()
  store.state.lead.sessionId = 'session-lead'
  sessions.crew.state = { ...store.state, work: [] }
  sessions.crew.workForSession = () => undefined
  const child = fakeAgent({ id: 'child-1', preset: 'standard', header: { origin: 'subagent', delegationDepth: 1, parentSession: 'session-lead' } })
  sessions.decorate(child)
  assert.ok(child.tools.own.has('crew_report'), 'crew_report exists for the very first request')

  // A nested subagent of a member is left alone.
  const nested = fakeAgent({ id: 'grandchild', preset: 'standard', header: { origin: 'subagent', delegationDepth: 2, parentSession: 'child-1' } })
  sessions.decorate(nested)
  assert.ok(!nested.tools.own.has('crew_report'), 'a member’s own subagents keep their tools')

  // Unrelated sessions are never touched.
  const other = fakeAgent({ id: 'session-other', preset: 'standard' })
  sessions.decorate(other)
  assert.equal(other.tools.own.size, 0)
}

console.log('decoration: ok (approval)')

// --- A recorded failure is cleared by a later success of the same step. ---------------------
// The panel showed "approval: this.applyApproval is not a function" long after the method was
// restored, because a failure was recorded and never cleared. An old error must not outlive its cause.
{
  const { sessions, store } = harness()
  // A member whose approval step throws, then a member whose approval step succeeds.
  const work = { id: 'wrk_x', memberId: 'mem_x', status: 'running', sessionId: 'session-x' }
  sessions.crew.workForSession = (id) => (id === 'session-x' ? work : undefined)
  sessions.crew.member = () => ({ id: 'mem_x', name: 'Scout', approval: 'workspace-write' })
  sessions.ctx.get = () => ({ set: () => { throw new Error('this.applyApproval is not a function') } })
  sessions.decorate(fakeAgent({ id: 'session-x', preset: 'standard', header: { origin: 'subagent', delegationDepth: 1 } }))
  assert.equal(store.state.lastError.where, 'approval')
  assert.match(store.state.lastError.message, /not a function/)

  // The same step succeeding later clears the record.
  const second = harness()
  second.store.state.lastError = store.state.lastError
  second.sessions.crew.workForSession = (id) => (id === 'session-y' ? { ...work, sessionId: 'session-y' } : undefined)
  second.sessions.crew.member = () => ({ id: 'mem_x', name: 'Scout', approval: 'workspace-write' })
  second.sessions.ctx.get = () => ({ set: () => {} })
  second.sessions.decorate(fakeAgent({ id: 'session-y', preset: 'standard', header: { origin: 'subagent', delegationDepth: 1 } }))
  assert.equal(second.store.state.lastError, null, 'a stale failure is cleared once its step works')
}

console.log('decoration: ok (stale error cleared)')
