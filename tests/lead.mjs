/** Lead creation test: workspace assignment, preset selection, title, decoration and reuse. */
import assert from 'node:assert/strict'
import { Sessions } from '../lib/sessions.js'
import { resolveSettings } from '../lib/settings.js'

const PRESET = 'dsh-crew-lead'
const created = []
const renamed = []
const decorated = []
const restrictions = []
const archived = []
const listed = []
let oldArchived = false
const guards = []
let resolvePreset = PRESET

function fakeStore(state) {
  return {
    state,
    update(mutator) {
      const draft = JSON.parse(JSON.stringify(this.state))
      mutator(draft)
      this.state = draft
      return draft
    },
  }
}
function fakeAgent(id, preset) {
  return {
    id,
    session: { id, header: { agentPreset: preset }, deriveMessages: () => [] },
    ctx: {
      tools: {
        register: (tool) => { decorated.push(tool.name); return () => {} },
        restrict: (restriction) => {
          if (restriction.allow?.includes('ask_user_question') && !restriction.settled) {
            // Model the real rule: an allow list may name only global tools.
            throw new Error('tools.restrict() names unknown global tool "ask_user_question"; known global tools: skill, bash')
          }
          restrictions.push({ ...restriction, settled: true })
          return () => {}
        },
        guard: (guard) => { guards.push(guard); return () => {} },
        definitions: () => [{ name: 'skill' }, { name: 'ask_user_question' }, { name: 'bash' }],
      },
      systemPrompt: { section: () => () => {} },
    },
  }
}
const crew = { state: { work: [] }, workForSession: () => undefined, members: () => [], groups: () => [], member: () => undefined, note: () => '', skill: () => '', group: () => undefined }
const selected = []
const handlers = {}
const ctx = {
  on: () => () => {},
  agents: { get: (id) => fakeAgent(id, resolvePreset) },
  inject(deps, callback) {
    callback({ on: (name, fn) => { handlers[name] = fn; return () => {} }, get: (name) => ctx.get(name) })
    return () => {}
  },
  get(name) {
    if (name === 'agentPresets') return { select: async (agent, preset) => { selected.push([agent.id, preset]); return preset } }
    if (name === 'workspaceRegistry') {
      return {
        archivedSessionIds: archived,
        list: () => [{ id: 'ws-existing', sessionIds: listed }],
        get: () => ({ id: 'ws-existing', sessionIds: listed, attachSession: async (id) => { listed.push(id) } }),
        resolveByPath: async (path) => ({ id: 'ws-existing', path }),
        create: async (path) => ({ id: 'ws-new', path }),
      }
    }
    if (name === 'permissionPresets') return { set: () => {} }
    if (name === 'sessions') return { list: () => [] }
    return undefined
  },
  sessionController: {
    list: async () => ({ items: [{ cwd: '/repo', updatedAt: 10 }, { cwd: '/old', updatedAt: 1 }] }),
    create: async (request) => { created.push(request); return { sessionId: request.sessionId } },
    rename: async (request) => { renamed.push(request) },
    resolveAgent: async (id) => ({ agent: fakeAgent(id, resolvePreset) }),
  },
}

const store = fakeStore({ lead: { sessionId: '' }, settings: {}, work: [] })
const sessions = new Sessions({ ctx, config: { stateDir: '/tmp', leadPreset: PRESET, memberPreset: 'standard', subagentProvider: 'spawn' }, store, crew, log: { warn: () => {} } })
sessions.storeSettings = () => resolveSettings(store.state.settings)
sessions.toolsFactory = () => [{ name: 'crew_members', description: 'x', parameters: {}, output: { schema: { type: 'object' }, render: () => [] }, execute: async () => ({}) }]

const agent = await sessions.ensureLead()
assert.equal(agent.id, store.state.lead.sessionId)
assert.equal(created.length, 1)
assert.equal(created[0].agentPreset, PRESET)
assert.equal(created[0].workspaceId, 'ws-existing')
assert.equal(created[0].cwd, undefined)
assert.deepEqual(renamed.at(-1), { sessionId: created[0].sessionId, title: 'Crew Lead' })
assert.ok(decorated.includes('crew_members'))
assert.ok(restrictions.every((r) => !r.allow.some((name) => name.startsWith('crew_'))), 'crew tools are scope-own and must not be named in restrict.allow')
for (const name of ['bash', 'edit', 'write', 'read', 'grep', 'glob', 'read_image', 'tool_call']) {
  assert.ok(!restrictions.at(-1).allow.includes(name), `Lead must not allow ${name}`)
}
assert.deepEqual(restrictions.at(-1).allow, ['skill'])
const guard = guards.at(-1)
assert.equal(guard({ name: 'crew_dispatch' }), undefined)
assert.match(guard({ name: 'mcp__kartta__grep' }), /dispatch/i)
assert.match(guard({ name: 'bash' }), /dispatch/i)

// A stored session on another preset is replaced rather than reused.
assert.equal(await sessions.ensureLead(), agent)

// Fresh instance, stored session on a foreign preset: a new session is created.
resolvePreset = 'standard'
oldArchived = false
const store2 = fakeStore({ lead: { sessionId: 'old-session' }, settings: {}, work: [] })
const sessions2 = new Sessions({ ctx, config: { stateDir: '/tmp', leadPreset: PRESET, memberPreset: 'standard', subagentProvider: 'spawn' }, store: store2, crew, log: { warn: () => {} } })
sessions2.storeSettings = () => resolveSettings(store2.state.settings)
sessions2.toolsFactory = () => []
created.length = 0
const agent2 = await sessions2.ensureLead()
assert.notEqual(agent2.id, 'old-session')
assert.equal(created.length, 1)
assert.equal(store2.state.lead.sessionId, agent2.id)
assert.equal(store.state.lead.agentPreset, PRESET)
assert.equal(store2.state.lead.agentPreset, PRESET)

// Stored Lead is archived: it must be replaced, not reused.
listed.splice(0, listed.length, 'session-archived')
archived.splice(0, archived.length, 'session-archived')
resolvePreset = PRESET
const store3 = fakeStore({ lead: { sessionId: 'session-archived', agentPreset: PRESET }, settings: {}, work: [] })
const sessions3 = new Sessions({ ctx, config: { stateDir: '/tmp', leadPreset: PRESET, memberPreset: 'standard', subagentProvider: 'spawn' }, store: store3, crew, log: { warn: () => {} } })
sessions3.storeSettings = () => resolveSettings(store3.state.settings)
sessions3.toolsFactory = () => []
created.length = 0
const agent3 = await sessions3.ensureLead()
assert.notEqual(agent3.id, 'session-archived')
assert.equal(created.length, 1)
assert.equal(store3.state.lead.sessionId, agent3.id)

// The Web UI re-selects its default preset when a blank Session opens; Crew must put its own back.
const sessions4 = new Sessions({ ctx, config: { stateDir: '/tmp', leadPreset: PRESET, memberPreset: 'standard', subagentProvider: 'spawn' }, store: fakeStore({ lead: { sessionId: 'session-archived', agentPreset: PRESET }, settings: {}, work: [] }), crew, log: { warn: () => {} } })
sessions4.storeSettings = () => resolveSettings({})
sessions4.toolsFactory = () => []
const stop = sessions4.install()
handlers['agent-preset/selected']('session-archived', 'standard')
assert.deepEqual(selected.at(-1), ['session-archived', PRESET])
stop()

console.log('lead: ok')
