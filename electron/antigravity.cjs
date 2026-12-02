'use strict'

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { findEnclosingProjectRoot, inspectProject, deduplicateProjectsByRecency } = require('./projects.cjs')

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function getAntigravityBrainDir() {
  return path.join(os.homedir(), '.gemini', 'antigravity', 'brain')
}

function extractUserRequestText(rawContent) {
  if (!rawContent || typeof rawContent !== 'string') return ''
  const match = rawContent.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i)
  const body = (match ? match[1] : rawContent).trim()
  return body.replace(/\s+/g, ' ').trim()
}

function extractProjectFoldersFromRaw(rawText) {
  if (!rawText) return []
  // Unescape common JSON escape sequences so Windows paths stop cleanly at newlines/tabs
  const unescaped = rawText
    .replace(/\\r\\n|\\n|\\r|\\t/g, '\n')
    .replace(/\\\\/g, '\\')
  const rx = /[A-Z]:\\[^"'`<>\r\n\t*?|:]{3,180}/g
  const counts = new Map()
  const inspectedPaths = new Map()
  let m
  let scanned = 0
  while ((m = rx.exec(unescaped)) !== null && scanned < 600) {
    scanned++
    let candidate = m[0].replace(/[\\,.;:)\]}]+$/, '').trim()
    if (
      !candidate ||
      /\\\.|AppData|Program Files|Windows\\|Temp\\|node_modules/i.test(candidate)
    ) {
      continue
    }
    // Trim trailing words after spaces if the full path doesn't exist
    if (!fs.existsSync(candidate)) {
      const cut = candidate.split(/\s+/)[0].replace(/[\\,.;:)\]}]+$/, '')
      if (cut && fs.existsSync(cut)) candidate = cut
      else continue
    }
    let root = inspectedPaths.get(candidate)
    if (root === undefined) {
      root = findEnclosingProjectRoot(candidate)
      inspectedPaths.set(candidate, root)
    }
    if (root && !/\\\./.test(root)) {
      const key = root.toLowerCase()
      const prev = counts.get(key) || { path: root, hits: 0 }
      prev.hits++
      counts.set(key, prev)
    }
  }

  const detailed = Array.from(counts.values()).map(({ path: dirPath, hits }) => {
    const info = inspectProject(dirPath)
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
          id: Buffer.from(dirPath.toLowerCase()).toString('base64url'),
          name: path.basename(dirPath),
          path: dirPath,
          stack: [],
          mtimeMs: 0,
          lastUpdatedAt: '',
          hits,
        }
  })

  // Deduplicate multiple copies of the same app -> keep the most recently updated copy!
  const deduped = deduplicateProjectsByRecency(detailed)
  // Pick the single best match: prefer most recently updated (and referenced in this chat)
  deduped.sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0) || (b.hits || 0) - (a.hits || 0))
  return deduped.slice(0, 1)
}

function readConversationSummary(convDir, id) {
  const transcriptPath = path.join(convDir, '.system_generated', 'logs', 'transcript.jsonl')
  let mtimeMs = 0
  try {
    mtimeMs = fs.existsSync(transcriptPath)
      ? fs.statSync(transcriptPath).mtimeMs
      : fs.statSync(convDir).mtimeMs
  } catch {
    mtimeMs = 0
  }

  const userMessages = []
  let createdAt = ''
  let detectedProjects = []

  if (fs.existsSync(transcriptPath)) {
    try {
      // Read up to 512KB of compact transcript.jsonl so scanning 50+ chats stays instant
      const stat = fs.statSync(transcriptPath)
      const readLen = Math.min(stat.size, 524288)
      const fd = fs.openSync(transcriptPath, 'r')
      let raw = ''
      try {
        const buf = Buffer.alloc(readLen)
        fs.readSync(fd, buf, 0, readLen, 0)
        raw = buf.toString('utf8')
      } finally {
        fs.closeSync(fd)
      }

      detectedProjects = extractProjectFoldersFromRaw(raw)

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

  const title = userMessages[0]
    ? userMessages[0].slice(0, 95)
    : artifacts[0]
      ? `Artifact: ${artifacts[0]}`
      : `Conversation ${id.slice(0, 8)}`

  return {
    id,
    title,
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

function searchAntigravityConversations(query = '', options = {}) {
  const brainDir = options.brainDir || getAntigravityBrainDir()
  const limit = options.limit || 60
  if (!fs.existsSync(brainDir)) return []

  let dirs = []
  try {
    dirs = fs
      .readdirSync(brainDir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && UUID_RE.test(e.name))
  } catch {
    return []
  }

  const q = String(query || '').trim().toLowerCase()
  const results = []

  for (const d of dirs) {
    const summary = readConversationSummary(path.join(brainDir, d.name), d.name)
    if (q) {
      const hay = [
        summary.id,
        summary.title,
        ...summary.recentMessages,
        ...summary.artifacts,
        ...(summary.detectedProjects || []).map((p) => `${p.name} ${p.path}`),
      ]
        .join(' ')
        .toLowerCase()
      if (!hay.includes(q)) continue
    }
    results.push(summary)
  }

  results.sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0))
  return results.slice(0, limit)
}

function getAntigravityConversation(id, options = {}) {
  if (!id || !UUID_RE.test(String(id).trim())) return null
  const brainDir = options.brainDir || getAntigravityBrainDir()
  const convDir = path.join(brainDir, String(id).trim())
  if (!fs.existsSync(convDir)) return null
  return readConversationSummary(convDir, String(id).trim())
}

function buildConversationContextBlock(conv) {
  if (!conv) return ''
  const lines = [
    '',
    'LINKED ANTIGRAVITY CONVERSATION CONTEXT:',
    `- Conversation ID: ${conv.id} (link: conversation://${conv.id})`,
    `- Topic: ${conv.title}`,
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
  extractUserRequestText,
  searchAntigravityConversations,
  getAntigravityConversation,
  buildConversationContextBlock,
}
