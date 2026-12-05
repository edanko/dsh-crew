/** Host-side integration test with stand-in services: HTTP routes, Lead tools, prompts. Run with `node tests/host.mjs`. */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import assert from 'node:assert/strict'
import { Store } from '../lib/store.js'
import { Crew } from '../lib/crew.js'
import { registerRoutes } from '../lib/http.js'
import { leadTools } from '../lib/tools.js'
import { leadSection, memberPrompt } from '../lib/sessions.js'
import { resolveSettings } from '../lib/settings.js'

const dir = mkdtempSync(join(tmpdir(), 'crew-host-'))
const store = new Store(dir)
const settings = () => resolveSettings(store.state.settings)
const crew = new Crew(store, { settings, limits: { promptMaxChars: 8000, workMaxChars: 20000 } })
const dispatched = []
const sessions = {
  settings,
  dispatch: async (id) => { dispatched.push(id) },
  message: async () => {},
  ensureLead: async () => ({ id: 'lead-session' }),
  memberSession: (id) => store.state.work.filter((w) => w.memberId === id && w.sessionId).at(-1)?.sessionId || '',
}
let route
const ctx = {
  webServer: { register: (definition) => { route = definition; return () => {} } },
  sessionController: { modelCatalog: async () => ({ default: {} }) },
  logger: { warn: () => {} },
}

function request(method, url, body, headers = {}) {
  const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
  const req = Readable.from(chunks)
  req.method = method
  req.url = url
  req.headers = { 'x-crew': '1', host: '127.0.0.1:3080', ...headers }
  const res = {
    status: 0,
    body: '',
    writeHead(status) { this.status = status },
    end(data) { this.body = data === undefined || data === null ? '' : String(data) },
  }
  return { req, res }
}

try {
  registerRoutes({ ctx, crew, sessions, store, log: { warn: () => {} } })
  assert.ok(route && route.path === '/api/crew' && route.kind === 'prefix')

  const call = async (method, url, body, headers) => {
    const { req, res } = request(method, url, body, headers)
    await route.handler(req, res)
    return { status: res.status, json: res.body ? JSON.parse(res.body) : null }
  }

  // Authorization.
  assert.equal((await call('GET', '/api/crew/state', undefined, { 'x-crew': '' })).status, 403)

  // State.
  const state = await call('GET', '/api/crew/state')
  assert.equal(state.status, 200)
  assert.deepEqual(state.json.members, [])

  // Member actions.
  const added = await call('POST', '/api/crew/member', { action: 'add', name: 'Ada', role: 'editor', brief: 'Edit.' })
  assert.equal(added.status, 200, JSON.stringify(added.json))
  assert.equal(added.json.member.name, 'Ada')
  const updated = await call('POST', '/api/crew/member', { action: 'update', id: added.json.member.id, role: 'writer' })
  assert.equal(updated.json.member.role, 'writer')

  // Group + work.
  const group = await call('POST', '/api/crew/group', { action: 'add', name: 'Content' })
  assert.equal(group.json.group.name, 'Content')
  const work = await call('POST', '/api/crew/work', { action: 'dispatch', memberId: added.json.member.id, title: 'Post', brief: 'Write a post.' })
  assert.equal(work.status, 200, JSON.stringify(work.json))
  assert.equal(work.json.work.status, 'queued')
  assert.equal(dispatched.length, 1)
  await call('POST', '/api/crew/work', { action: 'supplement', id: work.json.work.id, text: 'Shorter.' })
  assert.equal(crew.workItem(work.json.work.id).supplements.length, 1)

  // Settings.
  const settingsCall = await call('POST', '/api/crew/settings', { patch: { language: { locale: 'ru' }, delegation: { maxParallel: 2 } } })
  assert.equal(settingsCall.status, 200, JSON.stringify(settingsCall.json))
  assert.equal(settingsCall.json.settings.language.locale, 'ru')
  assert.equal(settingsCall.json.settings.delegation.maxParallel, 2)

  // Lead tools.
  const tools = leadTools({ crew, sessions, ctx, config: {} })
  const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]))
  for (const tool of tools) assert.ok(tool.output && tool.output.schema && typeof tool.output.render === 'function', `${tool.name} has output`)
  assert.equal((await byName.crew_hire.execute({ name: 'Rhea', role: 'researcher' })).member.name, 'Rhea')
  const board = await byName.crew_work.execute({})
  assert.ok(Array.isArray(board.work))
  assert.ok(board.work.some((w) => w.title === 'Post'))

  // Prompts.
  const lead = leadSection({ crew, sessions })
  assert.match(lead, /Russian/)
  assert.match(lead, /two or three sentences/)
  const member = crew.member('Ada')
  const prompt = memberPrompt({ crew, member, work: crew.workItem(work.json.work.id), dir: '/tmp/ada', language: 'Russian' })
  assert.match(prompt, /crew_report/)
  assert.match(prompt, /Russian/)

    // Answering a question resumes the work, and the stage says what it waits for.
    {
    const asked = crew.state.work[0]
    crew.setWorkStatus(asked.id, 'waiting', { report: 'Need a branch name.', question: 'Which branch?' })
    const questionAsked = crew.workItem(asked.id)
    assert.equal(questionAsked.attention.question, 'Which branch?')

    const stateCall = await call('GET', '/api/crew/state')
    const row = stateCall.json.work.find((w) => w.id === asked.id)
    assert.equal(row.stage, 'person/answer')
    assert.equal(row.stageLabel, 'Awaiting answer')

    let answered = null
    sessions.answer = async (id, textValue) => {
      answered = { id, text: textValue }
      crew.updateWork(id, (w) => {
        w.attention = null
        w.status = 'running'
      })
      return crew.workItem(id)
    }
    const answerCall = await call('POST', '/api/crew/work', { action: 'answer', id: asked.id, text: 'Use main.' })
    assert.equal(answerCall.status, 200, JSON.stringify(answerCall.json))
    assert.deepEqual(answered, { id: asked.id, text: 'Use main.' })
    assert.equal(crew.workItem(asked.id).attention, null)
    assert.equal(crew.workItem(asked.id).status, 'running')
  }

  console.log('host: ok')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
