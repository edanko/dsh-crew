/** Domain-level smoke test: no DSH services required. Run with `node tests/smoke.mjs`. */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { Store } from '../lib/store.js'
import { Crew } from '../lib/crew.js'
import { mergeSettings, resolveSettings } from '../lib/settings.js'

const dir = mkdtempSync(join(tmpdir(), 'crew-test-'))
const store = new Store(dir)
const crew = new Crew(store, { settings: () => resolveSettings(store.state.settings), limits: { promptMaxChars: 8000, workMaxChars: 20000 } })

try {
  // Settings: defaults, merge, validation.
  const defaults = resolveSettings({})
  assert.equal(defaults.language.locale, 'en')
  assert.equal(defaults.approvals.default, 'workspace-write')
  const merged = mergeSettings({}, { language: { locale: 'ru' }, delegation: { maxParallel: 2 } }, { notesMaxChars: 20000, skillsMaxChars: 20000 })
  assert.equal(resolveSettings(merged).language.locale, 'ru')
  assert.equal(resolveSettings(merged).delegation.maxParallel, 2)
  assert.throws(() => mergeSettings({}, { nonsense: {} }, { notesMaxChars: 20000, skillsMaxChars: 20000 }))

  // Groups and members.
  const group = crew.addGroup({ name: 'Research', brief: 'Evidence first.' })
  const member = crew.addMember({ name: 'Scout', role: 'researcher', brief: 'Answer literally.', groupId: group.id })
  assert.equal(crew.member('Scout').id, member.id)
  assert.throws(() => crew.addMember({ name: 'Scout' }), /already exists/)
  crew.updateMember(member.id, { role: 'analyst' })
  assert.equal(crew.member('Scout').role, 'analyst')
  crew.setNote(member.id, 'Prefers short answers.')
  assert.equal(crew.note(member.id), 'Prefers short answers.')
  crew.setSkill(member.id, '- cite the source')
  assert.equal(crew.skill(member.id), '- cite the source')

  // Work lifecycle.
  const work = crew.createWork({ memberId: member.id, title: 'Brief', brief: 'Write it.' })
  assert.equal(crew.workItem(work.id).status, 'queued')
  crew.setWorkStatus(work.id, 'running')
  assert.ok(crew.workItem(work.id).startedAt > 0)
  crew.updateWork(work.id, (w) => { w.sessionId = 'session-test' })
  assert.equal(crew.workForSession('session-test').id, work.id)
  crew.appendSupplement(work.id, 'Add a conclusion.')
  assert.equal(crew.workItem(work.id).supplements.length, 1)
  crew.setWorkStatus(work.id, 'review', { report: 'Done.', reportStatus: 'review' })
  assert.equal(crew.counts().needsPerson, 1)
  crew.setWorkStatus(work.id, 'done')
  assert.equal(crew.counts().needsPerson, 0)

  // Persistence round trip.
  const again = new Store(dir)
  assert.equal(again.state.members.length, 1)
  assert.equal(again.state.work[0].status, 'done')
  assert.equal(again.state.notes[member.id].text, 'Prefers short answers.')

  console.log('smoke: ok')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
