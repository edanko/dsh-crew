/** Same-origin management API for the Crew panel. One page polls `/state`; actions are typed POSTs. */
import { resolveSettings } from './settings.js'
import { STAGES, workStage } from './crew.js'
import { BUILD } from './version.js'
import { clip } from './util.js'

const MAX_BODY = 1024 * 1024

function send(res, status, value) {
  const body = JSON.stringify(value ?? null)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new Error('Request body is too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (!raw) return resolve({})
      try {
        resolve(JSON.parse(raw))
      } catch {
        reject(new Error('The request body is not JSON'))
      }
    })
    req.on('error', reject)
  })
}

/** Same-origin panel check: our own header, and any Origin must match the Host being served. */
function allowed(req) {
  if (req.headers['x-crew'] !== '1') return false
  const origin = req.headers.origin
  if (!origin) return true
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

export function registerRoutes({ ctx, crew, sessions, store, log }) {
  const view = async (withModels) => {
    const state = store.state
    const settings = resolveSettings(state.settings)
    const members = crew.members({ includeArchived: true }).map((m) => ({
      ...m,
      groupName: crew.group(m.groupId)?.name || '',
      note: crew.note(m.id),
      skill: crew.skill(m.id),
      sessionId: sessions.memberSession(m.id) || '',
    }))
    const groups = crew.groups()
    const work = [...state.work]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 200)
      .map((w) => ({ ...w, stage: workStage(w), stageLabel: STAGES[workStage(w)] }))
    const result = {
      lead: { sessionId: state.lead.sessionId },
      counts: crew.counts(),
      debug: { build: BUILD, lastError: state.lastError || null },
      settings,
      members,
      groups,
      work,
      activity: state.activity.slice(-120).reverse(),
    }
    if (withModels) {
      try {
        result.models = await ctx.sessionController.modelCatalog()
      } catch (error) {
        result.models = { error: String(error?.message || error) }
      }
    }
    return result
  }

  const handle = async (req, res, url) => {
    if (req.method === 'OPTIONS') {
      send(res, 204, null)
      return
    }
    if (!allowed(req)) {
      send(res, 403, { error: 'forbidden', hint: 'The Crew API is for the Crew panel, same origin.' })
      return
    }
    const path = url.pathname.replace(/^\/api\/crew/, '') || '/'
    const body = req.method === 'POST' ? await readBody(req) : {}
    try {
      if (req.method === 'GET' && path === '/state') {
        send(res, 200, await view(url.searchParams.get('models') === '1'))
        return
      }
      if (req.method === 'POST' && path === '/lead') {
        const agent = await sessions.ensureLead({ refresh: true })
        send(res, 200, { sessionId: agent.id })
        return
      }
      if (req.method === 'POST' && path === '/member') {
        const { action } = body
        if (action === 'add') {
          let groupId = ''
          if (body.group) {
            const group = crew.group(body.group)
            groupId = group ? group.id : crew.addGroup({ name: body.group }).id
          }
          const member = crew.addMember({ ...body, groupId })
          send(res, 200, { member: crew.member(member.id) })
          return
        }
        if (action === 'update') {
          const patch = { ...body }
          delete patch.action
          delete patch.id
          if (body.group !== undefined) {
            patch.groupId = body.group ? (crew.group(body.group)?.id || crew.addGroup({ name: body.group }).id) : ''
          }
          const member = crew.updateMember(body.id, patch)
          send(res, 200, { member })
          return
        }
        if (action === 'archive') {
          crew.archiveMember(body.id)
          send(res, 200, { archived: true })
          return
        }
        throw new Error(`Unknown member action: ${action}`)
      }
      if (req.method === 'POST' && path === '/group') {
        if (body.action === 'add') {
          send(res, 200, { group: crew.addGroup(body) })
          return
        }
        if (body.action === 'update') {
          send(res, 200, { group: crew.updateGroup(body.id, { name: body.name, brief: body.brief }) })
          return
        }
        if (body.action === 'remove') {
          crew.removeGroup(body.id)
          send(res, 200, { removed: true })
          return
        }
        throw new Error(`Unknown group action: ${body.action}`)
      }
      if (req.method === 'POST' && path === '/work') {
        const { action } = body
        if (action === 'dispatch') {
          const member = crew.member(body.memberId || body.member)
          if (!member) throw new Error('No such member')
          const work = crew.createWork({ memberId: member.id, title: body.title, brief: body.brief, by: 'you' })
          sessions.dispatch(work.id).catch((error) => log?.warn?.(`crew dispatch failed: ${String(error)}`))
          send(res, 200, { work: crew.workItem(work.id) })
          return
        }
        if (action === 'supplement') {
          crew.appendSupplement(body.id, body.text)
          const work = crew.workItem(body.id)
          sessions.dispatch(body.id).catch(() => undefined)
          send(res, 200, { work })
          return
        }
        if (action === 'rerun') {
          const source = crew.workItem(body.id)
          if (!source) throw new Error('No such work')
          const next = crew.createWork({
            memberId: source.memberId,
            groupId: source.groupId,
            title: source.title,
            brief: source.brief,
            by: 'you',
            rerunOf: source.id,
          })
          sessions.dispatch(next.id).catch(() => undefined)
          send(res, 200, { work: crew.workItem(next.id) })
          return
        }
        if (action === 'stop') {
          sessions.stop(body.id)
          send(res, 200, { work: crew.workItem(body.id) })
          return
        }
        if (action === 'answer') {
          const work = await sessions.answer(body.id, body.text)
          send(res, 200, { work })
          return
        }
        if (action === 'settle') {
          crew.setWorkStatus(body.id, body.status || 'done', { report: body.report })
          send(res, 200, { work: crew.workItem(body.id) })
          return
        }
        throw new Error(`Unknown work action: ${action}`)
      }
      if (req.method === 'POST' && path === '/message') {
        await sessions.message(body.id, body.text)
        send(res, 200, { sent: true })
        return
      }
      if (req.method === 'POST' && path === '/note') {
        if (body.notes !== undefined) crew.setNote(body.id, body.notes)
        if (body.skills !== undefined) crew.setSkill(body.id, body.skills)
        send(res, 200, { saved: true })
        return
      }
      if (req.method === 'POST' && path === '/settings') {
        const patch = body.patch && typeof body.patch === 'object' ? body.patch : body
        const { mergeSettings } = await import('./settings.js')
        const next = mergeSettings(store.state.settings, patch, { notesMaxChars: 20000, skillsMaxChars: 20000 })
        store.update((s) => {
          s.settings = next
        })
        send(res, 200, { settings: resolveSettings(next) })
        return
      }
      send(res, 404, { error: `No Crew route: ${req.method} ${path}` })
    } catch (error) {
      send(res, 400, { error: String(error?.message || error) })
    }
  }

  const disposer = ctx.webServer.register({
    kind: 'prefix',
    path: '/api/crew',
    handler: (req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      return handle(req, res, url).catch((error) => {
        log?.warn?.(`crew api failed: ${String(error)}`)
        try {
          send(res, 500, { error: 'internal' })
        } catch {
          /* response already closed */
        }
      })
    },
  })
  return disposer
}
