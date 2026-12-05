/**
 * Isolation that actually isolates.
 *
 * A member's directory starts empty, so a member asked to change a repository either works in the
 * wrong place or fails. The prepare command runs once, before a member's first dispatch, in the
 * isolation root, and is expected to produce the directory's content — typically a `git worktree`
 * checkout of the repository the brief names. It receives the same variables the member reads in
 * its prompt, so one configured command works for every member.
 *
 * The command is operator configuration, run with the operator's own permissions, exactly like the
 * member's own shell tool. It is not a sandbox.
 */
import { execFile } from 'node:child_process'
import { mkdirSync, readdirSync } from 'node:fs'

/** Default budget for one prepare command, matching the reference implementation's ten minutes. */
export const PREPARE_TIMEOUT_MS = 10 * 60 * 1000

/**
 * The variables a prepare command and a member prompt share.
 * @param {{dir: string, member: {id: string, name: string}, workspace: string, root: string, work: {id: string, title: string}}} input
 * @returns {Record<string, string>} environment variables, none of them a credential
 */
export function executionVariables({ dir, member, workspace, root, work }) {
  return {
    DSH_CREW_DIR: dir,
    DSH_CREW_MEMBER: member?.name || '',
    DSH_CREW_MEMBER_ID: member?.id || '',
    DSH_CREW_WORKSPACE: workspace || '',
    DSH_CREW_ROOT: root || '',
    DSH_CREW_WORK: work?.id || '',
    DSH_CREW_TITLE: work?.title || '',
  }
}

/** Whether a directory has any entry at all; a missing directory counts as empty. */
export function isEmptyDir(dir) {
  try {
    return readdirSync(dir).length === 0
  } catch {
    return true
  }
}

/**
 * Run one shell command to populate a member directory.
 * @returns {Promise<{ok: boolean, output: string}>} ok is true only on exit code 0
 */
export function runPrepare(command, { cwd, env, timeoutMs = PREPARE_TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    execFile(
      'sh',
      ['-c', command],
      { cwd, env, timeout: timeoutMs, maxBuffer: 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        const output = `${String(stdout || '')}${String(stderr || '')}`.trim()
        if (error) {
          const reason = error.killed ? `timed out after ${Math.round(timeoutMs / 60000)} minutes` : error.message
          resolve({ ok: false, output: output ? `${output}\n${reason}` : String(reason) })
          return
        }
        resolve({ ok: true, output })
      },
    )
  })
}

/**
 * Make a member directory ready for its first dispatch, once.
 *
 * Nothing happens when the directory already has content: a prepared checkout, or a member's own
 * explicit directory, is used as it is. With no command configured the directory is simply created,
 * which is the honest minimum — a member then works where the brief tells it to.
 *
 * @returns {Promise<{ok: boolean, prepared: boolean, output: string, dir: string}>}
 */
export async function prepareDirectory({ dir, command, env, timeoutMs = PREPARE_TIMEOUT_MS, log }) {
  const shell = String(command || '').trim()
  try {
    mkdirSync(dir, { recursive: true })
  } catch (error) {
    return { ok: false, prepared: false, output: `Cannot create ${dir}: ${String(error?.message || error)}`, dir }
  }
  if (!shell) return { ok: true, prepared: false, output: '', dir }
  if (!isEmptyDir(dir)) return { ok: true, prepared: false, output: '', dir }
  log?.info?.(`crew: preparing ${dir}`)
  const result = await runPrepare(shell, { cwd: env.DSH_CREW_ROOT || dir, env, timeoutMs })
  if (!result.ok) return { ...result, prepared: false, dir }
  // The command ran in the isolation root, so it must place content in `$DSH_CREW_DIR` itself.
  // A command that succeeds without producing anything would leave the member working outside
  // its isolation, which is exactly the failure this command exists to prevent.
  if (isEmptyDir(dir)) {
    return {
      ok: false,
      prepared: false,
      dir,
      output: `The prepare command finished but left ${dir} empty. Build the checkout in "$DSH_CREW_DIR".`,
    }
  }
  return { ...result, prepared: true, dir }
}
