'use strict'

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { findEnclosingProjectRoot, inspectProject, deduplicateProjectsByRecency } = require('./projects.cjs')

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// In-memory cache so typing in search filters in <1ms with zero git/disk stalls
let cachedIndex = { dir: '', at: 0, items: [] }
const CACHE_TTL_MS = 15000

function getAntigravityRootDir() {
  return path.join(os.homedir(), '.gemini', 'antigravity')
}

function getAntigravityBrainDir() {
  return path.join(getAntigravityRootDir(), 'brain')
}

function getAntigravityAnnotationsDir(brainDir) {
  // When using a custom brainDir in tests, look for sibling annotations/ folder
  return path.join(path.dirname(brainDir || getAntigravityBrainDir()), 'annotations')
}

function readAnnotationMeta(annotationsDir, id) {
  const filePath = path.join(annotationsDir, `${id}.pbtxt`)
  try {
    if (!fs.existsSync(filePath)) return null
    const raw = fs.readFileSync(filePath, 'utf8')
    const titleMatch = raw.match(/title:\s*"((?:\\.|[^"\\])*)"/)
    const title = titleMatch
      ? titleMatch[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim()
      : ''
    const pinned = /\bpinned:\s*true\b/.test(raw)
    const viewMatch = raw.match(/last_user_view_time:\s*\{\s*seconds:\s*(\d+)/)
    const lastViewedMs = viewMatch ? Number(viewMatch[1]) * 1000 : 0
    return { title, pinned, lastViewedMs }
  } catch {
    return null
  }
}

function extractUserRequestText(rawContent) {
  if (!rawContent || typeof rawContent !== 'string') return ''
  const match = rawContent.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i)
  const body = (match ? match[1] : rawContent).trim()
  return body.replace(/\s+/g, ' ').trim()
}

function extractProjectFoldersFromRaw(rawText, fastProjectCache) {
  if (!rawText) return []
  const unescaped = rawText
    .replace(/\\r\\n|\\n|\\r|\\t/g, '\n')
    .replace(/\\\\/g, '\\')
  const rx = /[A-Z]:\\[^"'`<>\r\n\t*?|:]{3,180}/g
  const counts = new Map()
  const resolvedPaths = new Map()
  let m
  let scanned = 0
  while ((m = rx.exec(unescaped)) !== null && scanned < 400) {
    scanned++
    let candidate = m[0].replace(/[\\,.;:)\]}]+$/, '').trim()
    if (!candidate || /\\\.|AppData|Program Files|Windows\\|Temp\\|node_modules/i.test(candidate)) {
      continue
    }
    if (!fs.existsSync(candidate)) {
      const cut = candidate.split(/\s+/)[0].replace(/[\\,.;:)\]}]+$/, '')
      if (cut && fs.existsSync(cut)) candidate = cut
      else continue
    }
    let root = resolvedPaths.get(candidate)
    if (root === undefined) {
      root = findEnclosingProjectRoot(candidate)
      resolvedPaths.set(candidate, root)
    }
    if (root && !/\\\./.test(root)) {
      const key = root.toLowerCase()
      const prev = counts.get(key) || { path: root, hits: 0 }
      prev.hits++
      counts.set(key, prev)
    }
  }

  const detailed = Array.from(counts.values()).map(({ path: dirPath, hits }) => {
    const cacheKey = dirPath.toLowerCase()
    let info = fastProjectCache?.get(cacheKey)
    if (!info) {
      // Fast mode: zero git.exe spawns so UI never freezes or crashes!
      info = inspectProject(dirPath, { fast: true })
      if (info && fastProjectCache) fastProjectCache.set(cacheKey, info)
    }
    return info
      ? {
          id: info.id,
          name: info.name,
          path: info.path,
          stack: info.stack,
          mtimeMs: info.mtimeMs || 0,
          lastUpdatedAt: info.lastUpdatedAt || '',
          hits,
        }
      : {
          id: Buffer.from(cacheKey).toString('base64url'),
          name: path.basename(dirPath),
          path: dirPath,
          stack: [],
          mtimeMs: 0,
          lastUpdatedAt: '',
          hits,
        }
  })

  const deduped = deduplicateProjectsByRecency(detailed)
  deduped.sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0) || (b.hits || 0) - (a.hits || 0))
  return deduped.slice(0, 1)
}

function readConversationSummary(convDir, id, annotationsDir, fastProjectCache) {
  const annotation = readAnnotationMeta(annotationsDir, id)
  const transcriptPath = path.join(convDir, '.system_generated', 'logs', 'transcript.jsonl')
  let mtimeMs = 0
  try {
    mtimeMs = fs.existsSync(transcriptPath)
      ? fs.statSync(transcriptPath).mtimeMs
      : fs.statSync(convDir).mtimeMs
  } catch {
    mtimeMs = 0
  }
  if (annotation?.lastViewedMs && annotation.lastViewedMs > mtimeMs) {
    mtimeMs = annotation.lastViewedMs
  }

  const userMessages = []
  let createdAt = ''
  let detectedProjects = []

  if (fs.existsSync(transcriptPath)) {
    try {
      const stat = fs.statSync(transcriptPath)
      const fd = fs.openSync(transcriptPath, 'r')
      let raw = ''
      try {
        if (stat.size <= 327680) {
          const buf = Buffer.alloc(stat.size)
          fs.readSync(fd, buf, 0, stat.size, 0)
          raw = buf.toString('utf8')
        } else {
          // Read head (128KB) + tail (256KB) so we capture both first prompt and most recent project paths
          const head = Buffer.alloc(131072)
          const tail = Buffer.alloc(262144)
          fs.readSync(fd, head, 0, head.length, 0)
          fs.readSync(fd, tail, 0, tail.length, stat.size - tail.length)
          raw = head.toString('utf8') + '\n' + tail.toString('utf8')
        }
      } finally {
        fs.closeSync(fd)
      }

      detectedProjects = extractProjectFoldersFromRaw(raw, fastProjectCache)

      for (const line of raw.split(/\r?\n/)) {
        if (!line || !line.includes('"USER_INPUT"')) continue
        try {
          const obj = JSON.parse(line)
          if (obj.type !== 'USER_INPUT') continue
          if (!createdAt && obj.created_at) createdAt = obj.created_at
          const text = extractUserRequestText(obj.content)
          if (text && !/^continue\.?$/i.test(text)) {
            userMessages.push(text.slice(0, 220))
          }
        } catch {
          /* skip truncated last line */
        }
      }
    } catch {
      /* ignore unreadable transcript */
    }
  }

  let artifacts = []
  try {
    artifacts = fs
      .readdirSync(convDir, { withFileTypes: true })
      .filter((e) => e.isFile() && /\.md$/i.test(e.name))
      .map((e) => e.name)
      .slice(0, 10)
  } catch {
    artifacts = []
  }

  const sessionName = annotation?.title || ''
  const firstPrompt = userMessages[0] ? userMessages[0].slice(0, 95) : ''
  const title =
    sessionName ||
    firstPrompt ||
    (artifacts[0] ? `Artifact: ${artifacts[0]}` : `Conversation ${id.slice(0, 8)}`)

  return {
    id,
    title,
    sessionName,
    pinned: Boolean(annotation?.pinned),
    createdAt: createdAt || (mtimeMs ? new Date(mtimeMs).toISOString() : ''),
    updatedAt: mtimeMs ? new Date(mtimeMs).toISOString() : '',
    mtimeMs,
    messageCount: userMessages.length,
    recentMessages: userMessages.slice(-5),
    artifacts,
    detectedProjects,
    primaryProject: detectedProjects[0] || null,
    path: convDir,
  }
}

function loadAllConversations(brainDir, forceRefresh = false) {
  const now = Date.now()
  if (
    !forceRefresh &&
    cachedIndex.dir === brainDir &&
    now - cachedIndex.at < CACHE_TTL_MS &&
    cachedIndex.items.length > 0
  ) {
    return cachedIndex.items
  }
  if (!fs.existsSync(brainDir)) return []

  const annotationsDir = getAntigravityAnnotationsDir(brainDir)
  let dirs = []
  try {
    dirs = fs
      .readdirSync(brainDir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && UUID_RE.test(e.name))
  } catch {
    return []
  }

  const fastProjectCache = new Map()
  const hasAnnotationsDir = fs.existsSync(annotationsDir)
  const items = []
  for (const d of dirs) {
    const summary = readConversationSummary(path.join(brainDir, d.name), d.name, annotationsDir, fastProjectCache)
    // Skip internal subagent child folders (they have no annotation file / session name)
    if (hasAnnotationsDir && !summary.sessionName && !fs.existsSync(path.join(annotationsDir, `${d.name}.pbtxt`))) {
      continue
    }
    items.push(summary)
  }
  items.sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0))

  if (brainDir === getAntigravityBrainDir()) {
    cachedIndex = { dir: brainDir, at: now, items }
  }
  return items
}

function invalidateConversationCache() {
  cachedIndex = { dir: '', at: 0, items: [] }
}

function searchAntigravityConversations(query = '', options = {}) {
  const brainDir = options.brainDir || getAntigravityBrainDir()
  const limit = options.limit || 60
  const all = loadAllConversations(brainDir, Boolean(options.forceRefresh))
  const q = String(query || '').trim().toLowerCase()
  if (!q) return all.slice(0, limit)

  const scored = []
  for (const item of all) {
    const nameLow = (item.sessionName || item.title || '').toLowerCase()
    const idLow = item.id.toLowerCase()
    let score = 0
    if (nameLow === q || idLow === q) score = 100
    else if (nameLow.startsWith(q) || idLow.startsWith(q)) score = 80
    else if (nameLow.includes(q)) score = 60
    else if (idLow.includes(q)) score = 50
    else {
      const hay = [
        ...item.recentMessages,
        ...item.artifacts,
        ...(item.detectedProjects || []).map((p) => `${p.name} ${p.path}`),
      ]
        .join(' ')
        .toLowerCase()
      if (hay.includes(q)) score = 20
    }
    if (score > 0) scored.push({ item, score })
  }

  scored.sort((a, b) => b.score - a.score || (b.item.mtimeMs || 0) - (a.item.mtimeMs || 0))
  return scored.slice(0, limit).map((s) => s.item)
}

function getAntigravityConversation(id, options = {}) {
  if (!id || !UUID_RE.test(String(id).trim())) return null
  const brainDir = options.brainDir || getAntigravityBrainDir()
  const cleanId = String(id).trim()
  const convDir = path.join(brainDir, cleanId)
  if (!fs.existsSync(convDir)) return null
  return readConversationSummary(convDir, cleanId, getAntigravityAnnotationsDir(brainDir), new Map())
}

function buildConversationContextBlock(conv) {
  if (!conv) return ''
  const lines = [
    '',
    'LINKED ANTIGRAVITY CONVERSATION CONTEXT:',
    `- Session Name: ${conv.sessionName || conv.title}`,
    `- Conversation ID: ${conv.id} (link: conversation://${conv.id})`,
  ]
  if (conv.recentMessages?.length) {
    lines.push('- Recent user requests in this Antigravity conversation:')
    for (const msg of conv.recentMessages.slice(-4)) {
      lines.push(`  * ${msg}`)
    }
  }
  if (conv.artifacts?.length) {
    lines.push(`- Artifacts: ${conv.artifacts.join(', ')}`)
  }
  return lines.join('\n')
}

module.exports = {
  getAntigravityBrainDir,
  readAnnotationMeta,
  extractUserRequestText,
  invalidateConversationCache,
  searchAntigravityConversations,
  getAntigravityConversation,
  buildConversationContextBlock,
}
