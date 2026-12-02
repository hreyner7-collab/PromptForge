import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { detectProfileForApp, BUILTIN_PROFILES } = require('../electron/profiles.cjs')
const { cleanModelOutput, pickBestChatModel, localRuleEnhance, enhanceText, PROVIDER_DEFAULTS } = require('../electron/providers.cjs')
const { JsonStore } = require('../electron/store.cjs')
const { compareVersions, parseLatestRelease } = require('../electron/updater.cjs')
const {
  inspectProject,
  buildProjectContextBlock,
  deduplicateProjectsByRecency,
  getAvailableDrives,
  matchProjectForWindow,
} = require('../electron/projects.cjs')
const {
  extractUserRequestText,
  searchAntigravityConversations,
  buildConversationContextBlock,
} = require('../electron/antigravity.cjs')

test('detectProfileForApp routes coding apps to the right profiles', () => {
  assert.equal(detectProfileForApp({ processName: 'Antigravity.exe', windowTitle: 'Workspace' }), 'antigravity')
  assert.equal(detectProfileForApp({ processName: 'WindowsTerminal.exe', windowTitle: 'claude' }), 'claude-code')
  assert.equal(detectProfileForApp({ processName: 'Code.exe', windowTitle: 'app.ts - VS Code' }), 'code-general')
  assert.equal(detectProfileForApp({ processName: 'notepad.exe', windowTitle: 'notes.txt' }, 'grammar'), 'grammar')
})

test('cleanModelOutput strips wrapping code fences, quotes, and markdown for email/writing profiles', () => {
  assert.equal(cleanModelOutput('```markdown\nGoal: Fix bug.\n```'), 'Goal: Fix bug.')
  assert.equal(cleanModelOutput('"Fix login flow"'), 'Fix login flow')
  assert.equal(
    cleanModelOutput('**Subject:** Meeting Tomorrow\n\nHi **Alex**,\n\nSee you *soon*.', 'email'),
    'Subject: Meeting Tomorrow\n\nHi Alex,\n\nSee you soon.',
  )
  // Coding profiles keep markdown intact
  assert.equal(cleanModelOutput('Use **strict** mode', 'claude-code'), 'Use **strict** mode')
})

test('localRuleEnhance formats Claude Code, Bug Fix, and Email prompts cleanly', () => {
  const cc = localRuleEnhance('add dark mode toggle', { id: 'claude-code' })
  assert.match(cc, /Goal: Add dark mode toggle\./)
  assert.match(cc, /Verification \(Claude Code\):/)

  const bug = localRuleEnhance('crash on empty form', { id: 'bug-fix' })
  assert.match(bug, /Issue: Crash on empty form\./)
  assert.match(bug, /root cause/i)

  const email = localRuleEnhance('tell team release is ready friday', { id: 'email' })
  assert.match(email, /^Subject: Tell team release is ready friday/m)
})

test('enhanceText works out of the box with local-rules provider', async () => {
  const profile = BUILTIN_PROFILES.find((p) => p.id === 'antigravity')
  const res = await enhanceText({
    text: 'build windows exe installer',
    profile,
    providerConfig: { activeProvider: 'local-rules', providers: {} },
  })
  assert.equal(res.providerId, 'local-rules')
  assert.match(res.result, /Antigravity/)
})

test('pickBestChatModel skips audio/guard models and picks active Groq chat model', () => {
  assert.equal(PROVIDER_DEFAULTS.groq.model, 'openai/gpt-oss-120b')
  const picked = pickBestChatModel([
    'whisper-large-v3',
    'meta-llama/llama-prompt-guard-2-86m',
    'openai/gpt-oss-20b',
    'openai/gpt-oss-120b',
  ])
  assert.equal(picked, 'openai/gpt-oss-120b')
})

test('updater compares semver versions and parses GitHub release assets', () => {
  assert.equal(compareVersions('1.0.3', '1.0.2'), 1)
  assert.equal(compareVersions('v1.0.2', '1.0.2'), 0)
  assert.equal(compareVersions('1.0.1', '1.0.2'), -1)

  const parsed = parseLatestRelease(
    {
      tag_name: 'v1.0.3',
      html_url: 'https://github.com/hreyner7-collab/PromptForge/releases/tag/v1.0.3',
      body: 'Auto updater added',
      assets: [
        {
          name: 'PromptForge-Setup-1.0.3.exe',
          browser_download_url: 'https://github.com/hreyner7-collab/PromptForge/releases/download/v1.0.3/PromptForge-Setup-1.0.3.exe',
          size: 94000000,
        },
      ],
    },
    '1.0.2',
  )
  assert.equal(parsed.status, 'available')
  assert.equal(parsed.latestVersion, '1.0.3')
  assert.equal(parsed.assetName, 'PromptForge-Setup-1.0.3.exe')

  const same = parseLatestRelease({ tag_name: 'v1.0.3', assets: [] }, '1.0.3')
  assert.equal(same.status, 'up-to-date')
})

test('inspectProject extracts real app name, stack, commits, and builds context block', () => {
  const proj = inspectProject(path.resolve('.'))
  assert.ok(proj)
  assert.equal(proj.name, 'PromptForge')
  assert.ok(proj.stack.includes('Electron'))
  assert.ok(proj.stack.includes('React'))
  assert.ok(proj.keyFolders.includes('electron'))

  const block = buildProjectContextBlock(proj, [
    { projectId: proj.id, profileName: 'Claude Code', original: 'add auto updater to settings' },
  ])
  assert.match(block, /App Name: PromptForge/)
  assert.match(block, /Tech Stack:.*Electron/)
  assert.match(block, /add auto updater to settings/)
  assert.ok(!block.includes(proj.path), 'Project context should not leak raw local folder path')
  assert.ok(!/\bv1\.0\.\d+\b/.test(block), 'Project context should not leak release version numbers')
})

test('antigravity conversation search reads session names from annotations and matches by name or ID', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-ag-root-'))
  const tmpBrain = path.join(tmpRoot, 'brain')
  const tmpAnn = path.join(tmpRoot, 'annotations')
  try {
    const id = '4058b52e-3fed-458d-9f40-62e3bb90ce1c'
    const logDir = path.join(tmpBrain, id, '.system_generated', 'logs')
    fs.mkdirSync(logDir, { recursive: true })
    fs.mkdirSync(tmpAnn, { recursive: true })
    const repoPath = path.resolve('.')
    fs.writeFileSync(
      path.join(tmpAnn, `${id}.pbtxt`),
      'title:"simpmusic best one"  last_user_view_time:{seconds:1796229926  nanos:0}  pinned:true\n',
      'utf8',
    )
    fs.writeFileSync(
      path.join(logDir, 'transcript.jsonl'),
      JSON.stringify({
        type: 'USER_INPUT',
        created_at: '2026-12-02T14:00:00Z',
        content: `<USER_REQUEST>\nBuild PromptForge auto updater in ${repoPath}\\src\\App.tsx\n</USER_REQUEST>`,
      }) + '\n',
      'utf8',
    )

    assert.equal(extractUserRequestText('<USER_REQUEST>\n  hello world \n</USER_REQUEST>'), 'hello world')

    const bySessionName = searchAntigravityConversations('simpmusic best one', { brainDir: tmpBrain })
    assert.equal(bySessionName.length, 1)
    assert.equal(bySessionName[0].id, id)
    assert.equal(bySessionName[0].title, 'simpmusic best one')
    assert.equal(bySessionName[0].pinned, true)
    assert.equal(bySessionName[0].primaryProject?.name, 'PromptForge')
    assert.equal(bySessionName[0].primaryProject?.path.toLowerCase(), repoPath.toLowerCase())

    const byId = searchAntigravityConversations('4058b52e', { brainDir: tmpBrain })
    assert.equal(byId.length, 1)

    const ctx = buildConversationContextBlock(bySessionName[0])
    assert.match(ctx, /Session Name: simpmusic best one/)
    assert.match(ctx, /conversation:\/\/4058b52e-3fed-458d-9f40-62e3bb90ce1c/)
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true })
  }
})

test('deduplicateProjectsByRecency keeps only the most recently updated copy per app', () => {
  const deduped = deduplicateProjectsByRecency([
    { id: 'old', name: 'SimpMusic', path: 'C:\\old\\SimpMusic', mtimeMs: 1000 },
    { id: 'newest', name: 'SimpMusic', path: 'C:\\new\\SimpMusic', mtimeMs: 5000 },
    { id: 'mid', name: 'SimpMusic', path: 'C:\\mid\\SimpMusic', mtimeMs: 3000 },
    { id: 'other', name: 'PromptForge', path: 'C:\\PromptForge', mtimeMs: 4000 },
  ])
  assert.equal(deduped.length, 2)
  assert.equal(deduped[0].id, 'newest')
  assert.equal(deduped[0].olderCopiesCount, 2)
  assert.equal(deduped[1].id, 'other')
})

test('getAvailableDrives and matchProjectForWindow auto-select matching project & session', () => {
  const drives = getAvailableDrives()
  assert.ok(drives.length >= 1)

  const projects = [
    { id: 'pf', name: 'PromptForge', folderName: 'PromptForge', path: 'C:\\Users\\test\\PromptForge' },
    { id: 'sm', name: 'SimpMusic', folderName: 'SimpMusic', path: 'C:\\Users\\test\\SimpMusic' },
  ]
  const convs = [
    {
      id: '336e2192-c7b7-4871-98d0-a31fbc948045',
      sessionName: 'simpmusic best one',
      primaryProject: { path: 'C:\\Users\\test\\SimpMusic' },
    },
  ]

  const agMatch = matchProjectForWindow(
    { processName: 'Antigravity.exe', windowTitle: 'simpmusic best one — Antigravity' },
    projects,
    convs,
  )
  assert.equal(agMatch.appType, 'antigravity')
  assert.equal(agMatch.conversation?.id, '336e2192-c7b7-4871-98d0-a31fbc948045')
  assert.equal(agMatch.project?.id, 'sm')

  const ccMatch = matchProjectForWindow(
    { processName: 'WindowsTerminal.exe', windowTitle: 'claude — PromptForge' },
    projects,
    convs,
  )
  assert.equal(ccMatch.appType, 'claude-code')
  assert.equal(ccMatch.project?.id, 'pf')
})

test('JsonStore persists config, custom profiles, and history', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'promptforge-test-'))
  try {
    const store = new JsonStore(tmpDir)
    store.updateConfig({ theme: 'light', activeProfileId: 'antigravity' })
    store.upsertProfile({
      id: 'my-custom',
      name: 'My Custom',
      systemPrompt: 'Rewrite cleanly.',
    })
    store.addHistory({
      original: 'hi',
      enhanced: 'Hello.',
      profileId: 'grammar',
      profileName: 'Grammar',
      providerId: 'local-rules',
      model: 'built-in',
    })

    const reloaded = new JsonStore(tmpDir)
    assert.equal(reloaded.getConfig().theme, 'light')
    assert.equal(reloaded.getConfig().activeProfileId, 'antigravity')
    assert.ok(reloaded.getAllProfiles().some((p) => p.id === 'my-custom'))
    assert.equal(reloaded.getHistory().length, 1)

    reloaded.deleteProfile('my-custom')
    assert.ok(!reloaded.getAllProfiles().some((p) => p.id === 'my-custom'))
    reloaded.clearHistory()
    assert.equal(reloaded.getHistory().length, 0)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
