/** Prepare command, stages and structured questions. Run with `node tests/workflow.mjs`. */
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Store } from '../lib/store.js'
import { Crew, workStage, STAGES, needsPerson } from '../lib/crew.js'
import { prepareDirectory, executionVariables, isEmptyDir } from '../lib/prepare.js'
import { resolveSettings } from '../lib/settings.js'

const root = mkdtempSync(join(tmpdir(), 'crew-workflow-'))
const store = new Store(join(root, 'state'))
const settings = () => resolveSettings(store.state.settings)
const crew = new Crew(store, { settings, limits: { promptMaxChars: 8000, workMaxChars: 20000 } })

try {
  // ---------------------------------------------------------------- stages
  const member = crew.addMember({ name: 'Rhodes', role: 'engineer' })
  const work = crew.createWork({ memberId: member.id, title: 'Migrate', brief: 'Go.' })
  assert.equal(workStage(work), 'working/queued')
  assert.equal(STAGES['working/queued'], 'Queued')
  assert.equal(needsPerson('working/queued'), false)

  crew.setWorkStatus(work.id, 'running')
  assert.equal(workStage(crew.workItem(work.id)), 'working')
  assert.equal(needsPerson(workStage(crew.workItem(work.id))), false)

  crew.setWorkStatus(work.id, 'review')
  assert.equal(workStage(crew.workItem(work.id)), 'person/review')
  assert.equal(needsPerson('person/review'), true)

  crew.setWorkStatus(work.id, 'blocked')
  assert.equal(workStage(crew.workItem(work.id)), 'person/blocked')
  crew.setWorkStatus(work.id, 'failed')
  assert.equal(workStage(crew.workItem(work.id)), 'person/failed')
  crew.setWorkStatus(work.id, 'done')
  assert.equal(workStage(crew.workItem(work.id)), 'ended')
  assert.equal(needsPerson('ended'), false)

  // Counts derive from stages, so the panel number and the list cannot disagree.
  const work2 = crew.createWork({ memberId: member.id, title: 'Second', brief: 'Go.' })
  crew.setWorkStatus(work2.id, 'review')
  assert.equal(crew.counts().needsPerson, 1)
  assert.equal(crew.counts().running, 0)

  // ------------------------------------------------------------- attention
  crew.setWorkStatus(work2.id, 'waiting', { report: 'Need the branch name.', question: 'Which branch should I use?' })
  const asked = crew.workItem(work2.id)
  assert.equal(asked.status, 'waiting')
  assert.equal(asked.attention.question, 'Which branch should I use?')
  assert.equal(workStage(asked), 'person/answer')
  assert.equal(crew.counts().attention, 1)

  // An answer clears the question and reopens the work.
  crew.setWorkStatus(work2.id, 'running')
  assert.equal(crew.workItem(work2.id).attention, null)
  assert.equal(workStage(crew.workItem(work2.id)), 'working')

  // A question with status done is not outstanding.
  crew.setAttention(work2.id, 'Should I also update the docs?')
  assert.equal(workStage(crew.workItem(work2.id)), 'person/answer')
  crew.setWorkStatus(work2.id, 'done')
  assert.equal(crew.workItem(work2.id).attention, null)

  // -------------------------------------------------------------- prepare
  const workspace = join(root, 'workspace')
  mkdirSync(workspace, { recursive: true })
  const dir = join(root, 'work', 'rhodes')
  const env = executionVariables({ dir, member, workspace, root: join(root, 'work'), work })
  assert.equal(env.DSH_CREW_DIR, dir)
  assert.equal(env.DSH_CREW_WORKSPACE, workspace)
  assert.equal(env.DSH_CREW_MEMBER, 'Rhodes')
  assert.equal(env.DSH_CREW_WORK, work.id)

  // No command: the directory is created and nothing else happens.
  const plain = await prepareDirectory({ dir, command: '', env })
  assert.equal(plain.ok, true)
  assert.equal(plain.prepared, false)
  assert.ok(existsSync(dir))
  assert.equal(isEmptyDir(dir), true)

  // A command runs once, in the isolation root, with the variables.
  const prepared = await prepareDirectory({
    dir,
    command: 'echo "$DSH_CREW_MEMBER" > "$DSH_CREW_DIR/member.txt" && echo "$DSH_CREW_WORKSPACE" > "$DSH_CREW_DIR/workspace.txt"',
    env,
  })
  assert.equal(prepared.ok, true, prepared.output)
  assert.equal(prepared.prepared, true)
  assert.equal(isEmptyDir(dir), false)
  assert.equal(readFileSync(join(dir, 'member.txt'), 'utf8').trim(), 'Rhodes')

  // A second dispatch does not run it again: the directory already has content.
  const again = await prepareDirectory({ dir, command: 'echo second > "$DSH_CREW_DIR/second.txt"', env })
  assert.equal(again.prepared, false)
  assert.ok(!existsSync(join(dir, 'second.txt')))

  // A command that succeeds but produces nothing is a failure, not a silent success.
  const barrenDir = join(root, 'work', 'barren')
  const barren = await prepareDirectory({ dir: barrenDir, command: 'true', env })
  assert.equal(barren.ok, false)
  assert.match(barren.output, /left .* empty/)

  // A failing command reports the output and fails the work.
  const brokenDir = join(root, 'work', 'broken')
  const broken = await prepareDirectory({ dir: brokenDir, command: 'echo "no such repo" >&2; exit 3', env })
  assert.equal(broken.ok, false)
  assert.match(broken.output, /no such repo/)

  // The command runs in the isolation root, not in the member directory.
  const cwdDir = join(root, 'work', 'cwdcheck')
  const cwdRoot = join(root, 'work')
  const cwdResult = await prepareDirectory({
    dir: cwdDir,
    command: 'pwd > where.txt && echo x > "$DSH_CREW_DIR/inside.txt"',
    env: { ...env, DSH_CREW_DIR: cwdDir, DSH_CREW_ROOT: cwdRoot },
  })
  assert.equal(cwdResult.ok, true, cwdResult.output)
  assert.ok(existsSync(join(cwdRoot, 'where.txt')))

  // --------------------------------------------- settings carry the command
  const { mergeSettings } = await import('../lib/settings.js')
  const merged = mergeSettings({}, { isolation: { prepare: 'git worktree add "$DSH_CREW_DIR" HEAD' } }, { notesMaxChars: 20000, skillsMaxChars: 20000 })
  assert.equal(resolveSettings(merged).isolation.prepare, 'git worktree add "$DSH_CREW_DIR" HEAD')

  console.log('workflow: ok')
} finally {
  rmSync(root, { recursive: true, force: true })
}
