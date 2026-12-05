/**
 * Assert the published tarball carries every file the bundle loads.
 *
 * A DSH plugin is installed from its tarball, so a file missing from `files` breaks every install while
 * the checkout keeps working. `npm pack --json` returns an array in older npm and an object keyed by
 * package name from npm 11 on, so accept both.
 */
import { execSync } from 'node:child_process'

const REQUIRED = [
  'package.json', 'cordis.patch.yml', 'index.js', 'client.js', 'icon.svg',
  'README.md', 'LICENSE', 'locale/en.json', 'locale/ru.json',
  'lib/crew.js', 'lib/http.js', 'lib/prepare.js', 'lib/sessions.js',
  'lib/settings.js', 'lib/store.js', 'lib/tools.js', 'lib/util.js', 'lib/version.js',
]

const output = JSON.parse(execSync('npm pack --dry-run --json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
const entry = Array.isArray(output) ? output[0] : Object.values(output)[0]
if (!entry?.files) {
  console.error('pack-check: npm pack --json returned no file list')
  process.exit(1)
}

const packed = entry.files.map((file) => file.path)
const missing = REQUIRED.filter((path) => !packed.includes(path))
if (missing.length) {
  console.error(`pack-check: missing from the tarball: ${missing.join(', ')}`)
  process.exit(1)
}
console.log(`pack-check: all ${REQUIRED.length} required files are packed (${packed.length} total)`)
for (const path of packed) console.log(`  ${path}`)
