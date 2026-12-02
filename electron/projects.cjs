'use strict'

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.hg',
  '.svn',
  'dist',
  'build',
  'release',
  'out',
  'target',
  '.gradle',
  '.idea',
  '.vscode',
  '.next',
  '.nuxt',
  '.cache',
  '__pycache__',
  'venv',
  '.venv',
  'env',
  'bin',
  'obj',
  'coverage',
  'AppData',
  '$Recycle.Bin',
  'Windows',
  'Program Files',
  'Program Files (x86)',
])

const PROJECT_MARKERS = [
  'package.json',
  'settings.gradle.kts',
  'settings.gradle',
  'build.gradle.kts',
  'build.gradle',
  'Cargo.toml',
  'pyproject.toml',
  'go.mod',
  'pom.xml',
  'composer.json',
  '.git',
]

function getDefaultScanRoots() {
  const home = os.homedir()
  const candidates = [
    path.join(home, 'Downloads'),
    path.join(home, 'Desktop'),
    path.join(home, 'Documents'),
    path.join(home, 'Projects'),
    path.join(home, 'projects'),
    path.join(home, 'Code'),
    path.join(home, 'Dev'),
    path.join(home, 'source', 'repos'),
    path.join(home, 'IdeaProjects'),
    path.join(home, 'StudioProjects'),
    'C:\\Projects',
    'C:\\dev',
  ]
  const seen = new Set()
  const roots = []
  for (const dir of candidates) {
    const norm = dir.toLowerCase()
    if (seen.has(norm)) continue
    seen.add(norm)
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        roots.push(dir)
      }
    } catch {
      /* ignore inaccessible root */
    }
  }
  return roots
}

function readSmallFile(filePath, maxBytes = 8192) {
  try {
    if (!fs.existsSync(filePath)) return ''
    const fd = fs.openSync(filePath, 'r')
    try {
      const buf = Buffer.alloc(maxBytes)
      const bytes = fs.readSync(fd, buf, 0, maxBytes, 0)
      return buf.subarray(0, bytes).toString('utf8')
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return ''
  }
}

function runGit(dir, args) {
  try {
    return execFileSync('git', args, {
      cwd: dir,
      timeout: 1500,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString('utf8')
      .trim()
  } catch {
    return ''
  }
}

function parseReadmeSummary(dir) {
  const names = ['README.md', 'readme.md', 'Readme.md']
  for (const n of names) {
    const raw = readSmallFile(path.join(dir, n), 4096)
    if (!raw) continue
    const lines = raw.split(/\r?\n/)
    let title = ''
    const descLines = []
    for (const line of lines) {
      const t = line.trim()
      if (!title && /^#\s+/.test(t)) {
        title = t.replace(/^#+\s+/, '').replace(/[*`]/g, '').trim()
        continue
      }
      if (!t || t.startsWith('![') || t.startsWith('[!') || t.startsWith('<')) continue
      if (t.startsWith('#')) {
        if (descLines.length) break
        continue
      }
      descLines.push(t.replace(/\*\*/g, '').replace(/`/g, ''))
      if (descLines.join(' ').length > 180) break
    }
    return {
      title,
      description: descLines.join(' ').slice(0, 220),
    }
  }
  return { title: '', description: '' }
}

function inspectProject(dirPath, options = {}) {
  const skipGit = Boolean(options.fast)
  const folderName = path.basename(dirPath)
  let entries = []
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true })
  } catch {
    return null
  }
  const entryNames = new Set(entries.map((e) => e.name))

  let displayName = ''
  let description = ''
  const stack = new Set()
  let scripts = []

  // 1. Node / JS / TS / Electron / React
  if (entryNames.has('package.json')) {
    try {
      const pkg = JSON.parse(readSmallFile(path.join(dirPath, 'package.json'), 16384))
      displayName = pkg.productName || pkg.build?.productName || pkg.name || ''
      description = pkg.description || ''
      const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }
      if (allDeps.electron) stack.add('Electron')
      if (allDeps.react || allDeps['react-dom']) stack.add('React')
      if (allDeps.next) stack.add('Next.js')
      if (allDeps.vue) stack.add('Vue')
      if (allDeps.svelte) stack.add('Svelte')
      if (allDeps.vite) stack.add('Vite')
      if (allDeps.typescript) stack.add('TypeScript')
      if (allDeps.tailwindcss) stack.add('Tailwind')
      if (stack.size === 0) stack.add('Node.js')
      if (pkg.scripts && typeof pkg.scripts === 'object') {
        scripts = Object.keys(pkg.scripts).slice(0, 8)
      }
    } catch {
      stack.add('Node.js')
    }
  }

  // 2. Gradle / Android / Kotlin / Compose Multiplatform
  const gradleSettings = entryNames.has('settings.gradle.kts')
    ? 'settings.gradle.kts'
    : entryNames.has('settings.gradle')
      ? 'settings.gradle'
      : ''
  if (gradleSettings) {
    const raw = readSmallFile(path.join(dirPath, gradleSettings), 4096)
    const m = raw.match(/rootProject\.name\s*=\s*["']([^"']+)["']/)
    if (m && !displayName) displayName = m[1]
    stack.add('Gradle')
    if (entryNames.has('androidApp') || /android/i.test(raw)) stack.add('Android')
    if (entryNames.has('desktopApp') || /desktop/i.test(raw)) stack.add('Desktop JVM')
    if (gradleSettings.endsWith('.kts')) stack.add('Kotlin')
  }

  // 3. Rust
  if (entryNames.has('Cargo.toml')) {
    const raw = readSmallFile(path.join(dirPath, 'Cargo.toml'), 4096)
    const m = raw.match(/^\s*name\s*=\s*["']([^"']+)["']/m)
    if (m && !displayName) displayName = m[1]
    stack.add('Rust')
  }

  // 4. Python
  if (entryNames.has('pyproject.toml') || entryNames.has('requirements.txt')) {
    const raw = readSmallFile(path.join(dirPath, 'pyproject.toml'), 4096)
    const m = raw.match(/^\s*name\s*=\s*["']([^"']+)["']/m)
    if (m && !displayName) displayName = m[1]
    stack.add('Python')
  }

  // 5. Go
  if (entryNames.has('go.mod')) {
    const raw = readSmallFile(path.join(dirPath, 'go.mod'), 2048)
    const m = raw.match(/^module\s+(\S+)/m)
    if (m && !displayName) displayName = path.basename(m[1])
    stack.add('Go')
  }

  // 6. README enrichment
  const readme = skipGit ? { title: '', description: '' } : parseReadmeSummary(dirPath)
  if (!displayName && readme.title) displayName = readme.title
  if (!description && readme.description) description = readme.description
  if (!displayName) displayName = folderName

  // Top-level structure (skip noisy dirs)
  const keyFolders = entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !SKIP_DIRS.has(e.name))
    .map((e) => e.name)
    .slice(0, 12)

  // Git metadata + real last-updated timestamp (skipped in fast mode to avoid blocking UI)
  let gitBranch = ''
  let recentCommits = []
  let latestCommitMs = 0
  if (!skipGit && entryNames.has('.git')) {
    gitBranch = runGit(dirPath, ['rev-parse', '--abbrev-ref', 'HEAD'])
    const log = runGit(dirPath, ['log', '-n', '6', '--pretty=format:%s'])
    if (log) recentCommits = log.split(/\r?\n/).filter(Boolean)
    const ct = runGit(dirPath, ['log', '-1', '--format=%ct'])
    if (ct && /^\d+$/.test(ct)) latestCommitMs = Number(ct) * 1000
  }

  let mtimeMs = 0
  for (const probe of [
    dirPath,
    path.join(dirPath, '.git', 'index'),
    path.join(dirPath, '.git', 'HEAD'),
    path.join(dirPath, 'package.json'),
    path.join(dirPath, 'settings.gradle.kts'),
    path.join(dirPath, 'build.gradle.kts'),
  ]) {
    try {
      if (fs.existsSync(probe)) {
        const t = fs.statSync(probe).mtimeMs
        if (t > mtimeMs) mtimeMs = t
      }
    } catch {
      /* ignore */
    }
  }
  const lastUpdatedMs = Math.max(mtimeMs, latestCommitMs) || Date.now()

  return {
    id: Buffer.from(dirPath.toLowerCase()).toString('base64url'),
    name: displayName,
    folderName,
    path: dirPath,
    description,
    stack: Array.from(stack),
    keyFolders,
    scripts,
    gitBranch,
    recentCommits,
    lastScannedAt: new Date().toISOString(),
    lastUpdatedAt: new Date(lastUpdatedMs).toISOString(),
    mtimeMs: lastUpdatedMs,
  }
}

function isProjectDir(dirPath) {
  try {
    const names = new Set(fs.readdirSync(dirPath))
    return PROJECT_MARKERS.some((m) => names.has(m))
  } catch {
    return false
  }
}

function deduplicateProjectsByRecency(projects) {
  const byName = new Map()
  for (const p of projects || []) {
    const key = String(p.name || p.folderName || p.path).trim().toLowerCase()
    const existing = byName.get(key)
    if (!existing) {
      byName.set(key, { ...p, olderCopiesCount: 0 })
    } else if ((p.mtimeMs || 0) > (existing.mtimeMs || 0)) {
      byName.set(key, { ...p, olderCopiesCount: (existing.olderCopiesCount || 0) + 1 })
    } else {
      existing.olderCopiesCount = (existing.olderCopiesCount || 0) + 1
    }
  }
  return Array.from(byName.values()).sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0))
}

function scanForProjects(roots = getDefaultScanRoots(), maxDepth = 2, maxProjects = 50) {
  const found = []
  const visited = new Set()

  function walk(dir, depth) {
    if (found.length >= maxProjects || depth > maxDepth) return
    const key = dir.toLowerCase()
    if (visited.has(key)) return
    visited.add(key)

    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }

    for (const entry of entries) {
      if (found.length >= maxProjects) break
      if (!entry.isDirectory()) continue
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue

      const full = path.join(dir, entry.name)
      if (isProjectDir(full)) {
        const info = inspectProject(full)
        if (info) found.push(info)
        // Don't recurse inside a detected project (avoids scanning nested sub-packages)
        continue
      }
      if (depth + 1 <= maxDepth) {
        walk(full, depth + 1)
      }
    }
  }

  for (const root of roots) {
    if (isProjectDir(root)) {
      const info = inspectProject(root)
      if (info && !found.some((p) => p.id === info.id)) found.push(info)
    }
    walk(root, 0)
  }

  // Keep only the most recently updated copy when multiple versions of the same app exist
  return deduplicateProjectsByRecency(found)
}

function buildProjectContextBlock(project, projectHistory = []) {
  if (!project) return ''
  const lines = [
    '',
    'ACTIVE PROJECT CONTEXT (use this so vague requests like "make the app better" or "fix it" become concrete, grounded prompts for this exact project):',
    `- Project Name: ${project.name} (folder: ${project.path})`,
  ]
  if (project.description) lines.push(`- Summary: ${project.description}`)
  if (project.stack?.length) lines.push(`- Tech Stack: ${project.stack.join(', ')}`)
  if (project.keyFolders?.length) lines.push(`- Key Folders: ${project.keyFolders.join(', ')}`)
  if (project.scripts?.length) lines.push(`- Available Scripts: ${project.scripts.join(', ')}`)
  if (project.gitBranch) lines.push(`- Git Branch: ${project.gitBranch}`)
  if (project.recentCommits?.length) {
    lines.push('- Recent Git Commits:')
    for (const c of project.recentCommits.slice(0, 5)) {
      lines.push(`  * ${c}`)
    }
  }
  const recentForProject = (projectHistory || [])
    .filter((h) => h.projectId === project.id)
    .slice(0, 4)
  if (recentForProject.length) {
    lines.push('- Recent PromptForge History for This Project:')
    for (const h of recentForProject) {
      lines.push(`  * [${h.profileName}] ${String(h.original || '').slice(0, 120)}`)
    }
  }
  lines.push(
    '- Ground the rewritten prompt in this project name, tech stack, and real folders/scripts when relevant, without inventing files that were not mentioned.',
  )
  return lines.join('\n')
}

function findEnclosingProjectRoot(targetPath) {
  if (!targetPath || typeof targetPath !== 'string') return null
  let cur = path.resolve(targetPath)
  const home = os.homedir().toLowerCase()
  const rootDrive = path.parse(cur).root.toLowerCase()

  try {
    if (!fs.existsSync(cur)) return null
    if (fs.statSync(cur).isFile()) cur = path.dirname(cur)
  } catch {
    return null
  }

  let firstMatch = null
  let rootMatch = null
  for (let i = 0; i < 12; i++) {
    const low = cur.toLowerCase()
    if (low === rootDrive || low === home || low === path.join(home, 'downloads').toLowerCase()) {
      break
    }
    if (isProjectDir(cur)) {
      if (!firstMatch) firstMatch = cur
      try {
        const names = new Set(fs.readdirSync(cur))
        if (names.has('.git') || names.has('settings.gradle.kts') || names.has('settings.gradle')) {
          rootMatch = cur
        }
      } catch {
        /* ignore */
      }
    }
    const parent = path.dirname(cur)
    if (parent === cur) break
    cur = parent
  }
  return rootMatch || firstMatch
}

module.exports = {
  getDefaultScanRoots,
  isProjectDir,
  findEnclosingProjectRoot,
  deduplicateProjectsByRecency,
  inspectProject,
  scanForProjects,
  buildProjectContextBlock,
}
