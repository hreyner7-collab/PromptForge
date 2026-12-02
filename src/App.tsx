import React, { useEffect, useState } from 'react'
import {
  Sparkles,
  Layers,
  Cpu,
  History,
  Settings,
  Copy,
  Check,
  GitCompare,
  Minus,
  Square,
  X,
  Plus,
  Trash2,
  ExternalLink,
  RefreshCw,
  Loader2,
  Sun,
  Moon,
  Terminal,
  Wand2,
  Download,
  FolderGit2,
  FolderPlus,
  FolderOpen,
  GitBranch,
  Search,
  MessageSquare,
} from 'lucide-react'
import type { AntigravityConversation, AppState, Profile, UpdateInfo, UpdateProgress } from './types'
import { DiffView } from './components/DiffView'
import { QuickPanel } from './components/QuickPanel'
import { ResultPopover } from './components/ResultPopover'

type Tab = 'enhance' | 'projects' | 'antigravity' | 'profiles' | 'providers' | 'history' | 'settings'

const SAMPLE_PROMPTS: Record<string, string> = {
  'claude-code': 'add dark mode toggle to settings page and save it in localstorage make sure tests pass',
  antigravity: 'fix the slow startup on windows and make sure the exe installer still works on github',
  'bug-fix': 'app crashes with TypeError cannot read properties of undefined when clicking save on empty form',
}

export const App: React.FC = () => {
  const [state, setState] = useState<AppState | null>(null)
  const [tab, setTab] = useState<Tab>('enhance')
  const mode = window.location.hash.replace('#', '') || 'main'

  // Enhance Studio state
  const [input, setInput] = useState('')
  const [output, setOutput] = useState('')
  const [showDiff, setShowDiff] = useState(false)
  const [enhancing, setEnhancing] = useState(false)
  const [enhanceErr, setEnhanceErr] = useState('')
  const [copied, setCopied] = useState(false)

  // Profile editor state
  const [editingProfile, setEditingProfile] = useState<Partial<Profile> | null>(null)

  // Provider test state
  const [testResult, setTestResult] = useState<Record<string, { ok: boolean; message: string; testing?: boolean }>>({})
  const [ollamaModels, setOllamaModels] = useState<string[]>([])

  // History search
  const [historyQuery, setHistoryQuery] = useState('')

  // Projects state
  const [scanningProjects, setScanningProjects] = useState(false)
  const [projectQuery, setProjectQuery] = useState('')
  const [convLookupId, setConvLookupId] = useState('')
  const [convLookupMsg, setConvLookupMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [convLookingUp, setConvLookingUp] = useState(false)

  // Antigravity Conversation ID search state
  const [agQuery, setAgQuery] = useState('')
  const [agConversations, setAgConversations] = useState<AntigravityConversation[]>([])
  const [agLoading, setAgLoading] = useState(false)
  const [copiedId, setCopiedId] = useState('')

  // Auto-updater state
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [installingUpdate, setInstallingUpdate] = useState(false)
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null)
  const [updateErr, setUpdateErr] = useState('')

  useEffect(() => {
    window.promptforge.getState().then((s) => {
      setState(s)
      document.documentElement.className = s.config.theme || 'dark'
    })
    const offState = window.promptforge.onStateChanged((s) => {
      setState(s)
      document.documentElement.className = s.config.theme || 'dark'
    })
    const offTab = window.promptforge.onNavigateTab((t) => {
      if (['enhance', 'projects', 'antigravity', 'profiles', 'providers', 'history', 'settings'].includes(t)) {
        setTab(t as Tab)
      }
    })
    const offAvail = window.promptforge.onUpdateAvailable((info) => {
      setUpdateInfo(info)
    })
    const offProg = window.promptforge.onUpdateProgress((prog) => {
      setUpdateProgress(prog)
    })
    return () => {
      offState()
      offTab()
      offAvail()
      offProg()
    }
  }, [])

  useEffect(() => {
    if (tab !== 'antigravity') return
    let cancelled = false
    const timer = setTimeout(() => {
      setAgLoading(true)
      window.promptforge
        .searchAntigravityConversations(agQuery)
        .then((list) => {
          if (!cancelled) setAgConversations(list)
        })
        .finally(() => {
          if (!cancelled) setAgLoading(false)
        })
    }, agQuery ? 120 : 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [tab, agQuery])

  if (!state) return null
  if (mode === 'panel') return <QuickPanel state={state} />
  if (mode === 'popover') return <ResultPopover state={state} />

  const activeProfile =
    state.profiles.find((p) => p.id === state.config.activeProfileId) || state.profiles[0]
  const activeProviderMeta = state.providerDefaults[state.config.activeProvider]
  const projects = state.config.projects || []
  const activeProject = projects.find((p) => p.id === state.config.activeProjectId) || null
  const filteredProjects = projects.filter((p) => {
    if (!projectQuery.trim()) return true
    const q = projectQuery.toLowerCase()
    return (
      p.name.toLowerCase().includes(q) ||
      p.path.toLowerCase().includes(q) ||
      (p.description || '').toLowerCase().includes(q) ||
      (p.stack || []).some((s) => s.toLowerCase().includes(q))
    )
  })

  const handleScanProjects = async () => {
    setScanningProjects(true)
    try {
      await window.promptforge.scanProjects()
    } finally {
      setScanningProjects(false)
    }
  }

  const handleFindProjectByConvId = async () => {
    if (!convLookupId.trim() || convLookingUp) return
    setConvLookingUp(true)
    setConvLookupMsg(null)
    try {
      const res = await window.promptforge.selectProjectFromConversation(convLookupId.trim())
      if (res.ok && res.project) {
        setConvLookupMsg({
          ok: true,
          text: `Selected ${res.project.name} (${res.project.path}) from Antigravity chat ${res.conversation?.id.slice(0, 8) || convLookupId.trim()}.`,
        })
      } else {
        setConvLookupMsg({ ok: false, text: res.error || 'Could not find a project folder for that Conversation ID.' })
      }
    } finally {
      setConvLookingUp(false)
    }
  }

  const runEnhance = async () => {
    if (!input.trim() || enhancing) return
    setEnhancing(true)
    setEnhanceErr('')
    try {
      const res = await window.promptforge.enhance({
        text: input,
        profileId: activeProfile.id,
        targetApp: 'PromptForge Studio',
      })
      setOutput(res.enhanced)
    } catch (err: any) {
      setEnhanceErr(err?.message || String(err))
    } finally {
      setEnhancing(false)
    }
  }

  const updateProviderField = (providerId: string, field: 'baseUrl' | 'model' | 'apiKey', value: string) => {
    const patch: Record<string, any> = {
      providers: {
        ...state.config.providers,
        [providerId]: {
          ...state.config.providers[providerId],
          [field]: value,
        },
      },
    }
    // Zero-setup UX: pasting an API key automatically activates that provider
    if (field === 'apiKey' && value.trim().length > 8) {
      patch.activeProvider = providerId
    }
    window.promptforge.updateConfig(patch)
  }

  const handleTestProvider = async (providerId: string) => {
    setTestResult((prev) => ({ ...prev, [providerId]: { ok: true, message: 'Testing...', testing: true } }))
    const res = await window.promptforge.testProvider(providerId, state.config.providers[providerId])
    if (res.models) setOllamaModels(res.models)
    setTestResult((prev) => ({ ...prev, [providerId]: { ok: res.ok, message: res.message, testing: false } }))
  }

  const scanOllama = async () => {
    const res = await window.promptforge.listOllamaModels(state.config.providers.ollama?.baseUrl)
    if (res.ok) {
      setOllamaModels(res.models)
      if (res.models.length > 0) {
        updateProviderField('ollama', 'model', res.models[0])
      }
    }
    setTestResult((prev) => ({
      ...prev,
      ollama: {
        ok: res.ok && res.models.length > 0,
        message: res.ok
          ? res.models.length
            ? `Found ${res.models.length} Ollama model(s)`
            : 'Ollama running, but no models installed. Run: ollama pull llama3.2'
          : res.error || 'Ollama not detected',
      },
    }))
  }

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true)
    setUpdateErr('')
    try {
      const info = await window.promptforge.checkForUpdates()
      setUpdateInfo(info)
      if (info.status === 'error') setUpdateErr(info.error || 'Could not check for updates.')
    } catch (err: any) {
      setUpdateErr(err?.message || String(err))
    } finally {
      setCheckingUpdate(false)
    }
  }

  const handleInstallUpdate = async () => {
    if (!updateInfo?.downloadUrl || installingUpdate) return
    setInstallingUpdate(true)
    setUpdateErr('')
    setUpdateProgress({ received: 0, total: updateInfo.assetSize || 0, percent: 0 })
    try {
      await window.promptforge.installUpdate(updateInfo.downloadUrl, updateInfo.assetName || '')
    } catch (err: any) {
      setUpdateErr(err?.message || String(err))
      setInstallingUpdate(false)
    }
  }

  const filteredHistory = state.history.filter((h) => {
    if (!historyQuery.trim()) return true
    const q = historyQuery.toLowerCase()
    return (
      h.original.toLowerCase().includes(q) ||
      h.enhanced.toLowerCase().includes(q) ||
      h.profileName.toLowerCase().includes(q)
    )
  })

  return (
    <div className="app-shell">
      {/* Custom Frameless Titlebar */}
      <header className="titlebar">
        <div className="titlebar-brand">
          <div className="brand-mark">
            <Sparkles size={14} />
          </div>
          <span>PromptForge</span>
          <span className="free-pill">100% Free &amp; Open Source</span>
          <span style={{ fontSize: 11.5, color: 'var(--text-subtle)', fontWeight: 500 }}>
            v{state.version}
          </span>
          {updateInfo?.status === 'available' && (
            <button
              className="btn sm primary"
              style={{ padding: '2px 9px', fontSize: 11, WebkitAppRegion: 'no-drag' } as React.CSSProperties}
              onClick={() => setTab('settings')}
            >
              <Download size={11} /> Update v{updateInfo.latestVersion}
            </button>
          )}
        </div>

        <div className="titlebar-controls">
          <button
            className="win-btn"
            title="Toggle Dark / Light Theme"
            onClick={() =>
              window.promptforge.updateConfig({
                theme: state.config.theme === 'dark' ? 'light' : 'dark',
              })
            }
          >
            {state.config.theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
          <button className="win-btn" onClick={() => window.promptforge.windowControl('minimize')} title="Minimize">
            <Minus size={14} />
          </button>
          <button className="win-btn" onClick={() => window.promptforge.windowControl('maximize')} title="Maximize">
            <Square size={12} />
          </button>
          <button
            className="win-btn close"
            onClick={() => window.promptforge.windowControl('close')}
            title="Close (minimize to tray)"
          >
            <X size={15} />
          </button>
        </div>
      </header>

      <div className="workspace">
        {/* Sidebar */}
        <aside className="sidebar">
          <button className={`nav-item ${tab === 'enhance' ? 'active' : ''}`} onClick={() => setTab('enhance')}>
            <Wand2 size={16} /> Enhance Studio
          </button>
          <button className={`nav-item ${tab === 'projects' ? 'active' : ''}`} onClick={() => setTab('projects')}>
            <FolderGit2 size={16} /> Projects
            {projects.length > 0 && (
              <span className="badge" style={{ marginLeft: 'auto', fontSize: 10 }}>
                {projects.length}
              </span>
            )}
          </button>
          <button
            className={`nav-item ${tab === 'antigravity' ? 'active' : ''}`}
            onClick={() => setTab('antigravity')}
          >
            <Search size={16} /> Antigravity IDs
          </button>
          <button className={`nav-item ${tab === 'profiles' ? 'active' : ''}`} onClick={() => setTab('profiles')}>
            <Layers size={16} /> Profiles
          </button>
          <button className={`nav-item ${tab === 'providers' ? 'active' : ''}`} onClick={() => setTab('providers')}>
            <Cpu size={16} /> Free AI Providers
          </button>
          <button className={`nav-item ${tab === 'history' ? 'active' : ''}`} onClick={() => setTab('history')}>
            <History size={16} /> History
          </button>
          <button className={`nav-item ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
            <Settings size={16} /> Settings
          </button>

          <div className="sidebar-footer">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text)', fontWeight: 600 }}>
              <Terminal size={13} /> Global Hotkeys
            </div>
            <div className="kbd-row">
              <span>Quick Panel</span>
              <kbd>{state.config.shortcuts.togglePanel.replace('CommandOrControl', 'Ctrl')}</kbd>
            </div>
            <div className="kbd-row">
              <span>Enhance Selection</span>
              <kbd>{state.config.shortcuts.enhanceSelection.replace('CommandOrControl', 'Ctrl')}</kbd>
            </div>
            <div
              style={{
                marginTop: 4,
                paddingTop: 6,
                borderTop: '1px solid var(--border)',
                fontSize: 11,
                color: 'var(--text-subtle)',
              }}
            >
              Engine: <strong style={{ color: 'var(--text)' }}>{activeProviderMeta?.label.split(' ')[0]}</strong>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <main className="content">
          {tab === 'enhance' && (
            <>
              <div className="page-header">
                <div>
                  <h1 className="page-title">Enhance Studio</h1>
                  <p className="page-subtitle">
                    Craft sharper prompts for Claude Code, Antigravity, Cursor, or everyday writing — or press{' '}
                    <kbd>Ctrl+Shift+E</kbd> in any app.
                  </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <select
                    className="field"
                    style={{ width: 'auto', padding: '6px 10px', fontSize: 12.5 }}
                    value={state.config.promptDetail || 'detailed'}
                    onChange={(e) =>
                      window.promptforge.updateConfig({
                        promptDetail: e.target.value as 'concise' | 'detailed' | 'deep',
                      })
                    }
                    title="Control how detailed and long your enhanced prompts should be"
                  >
                    <option value="concise">Length: Concise</option>
                    <option value="detailed">Length: Detailed</option>
                    <option value="deep">Length: Deep Spec</option>
                  </select>
                  <select
                    className="field"
                    style={{ width: 'auto', maxWidth: 210, padding: '6px 10px', fontSize: 12.5 }}
                    value={state.config.activeProjectId || ''}
                    onChange={(e) =>
                      window.promptforge.updateConfig({ activeProjectId: e.target.value || null })
                    }
                    title="Select active project so PromptForge knows your app, stack, and history"
                  >
                    <option value="">No Project Context</option>
                    {projects.map((proj) => (
                      <option key={proj.id} value={proj.id}>
                        Project: {proj.name}
                      </option>
                    ))}
                  </select>
                  <button className="btn sm" onClick={() => setTab('providers')}>
                    <Cpu size={14} /> {activeProviderMeta?.label.split(' ')[0] || state.config.activeProvider}
                  </button>
                </div>
              </div>

              {activeProject && (
                <div
                  className="status-banner ok"
                  style={{ padding: '8px 12px', fontSize: 12, color: 'var(--text)', background: 'var(--accent-soft)', borderColor: 'rgba(124, 92, 255, 0.35)' }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <FolderGit2 size={14} />
                    <strong>{activeProject.name}</strong>
                    {activeProject.stack?.slice(0, 4).map((s) => (
                      <span key={s} className="badge" style={{ fontSize: 10 }}>
                        {s}
                      </span>
                    ))}
                    <span style={{ color: 'var(--text-muted)' }}>
                      Context &amp; history active — vague prompts like &ldquo;make the app better&rdquo; automatically target this app.
                    </span>
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="btn sm"
                      onClick={() => window.promptforge.openProjectFolder(activeProject.path)}
                      title="Open project folder in File Explorer"
                    >
                      <FolderOpen size={12} /> Open Folder
                    </button>
                    <button className="btn sm" onClick={() => setTab('projects')}>
                      Manage
                    </button>
                  </div>
                </div>
              )}

              <div className="chip-row">
                {state.profiles.map((p) => (
                  <button
                    key={p.id}
                    className={`chip ${activeProfile.id === p.id ? 'active' : ''}`}
                    onClick={() => window.promptforge.updateConfig({ activeProfileId: p.id })}
                  >
                    {p.name}
                    <span style={{ fontSize: 10.5, opacity: 0.7 }}>{p.badge}</span>
                  </button>
                ))}
              </div>

              {state.config.activeConversationId && (
                <div
                  className="status-banner ok"
                  style={{ padding: '7px 12px', fontSize: 12 }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <MessageSquare size={14} />
                    Linked Antigravity Conversation:{' '}
                    <kbd>{state.config.activeConversationId}</kbd>
                  </span>
                  <button
                    className="btn sm"
                    onClick={() => window.promptforge.updateConfig({ activeConversationId: null })}
                  >
                    Unlink
                  </button>
                </div>
              )}

              {enhanceErr && (
                <div className="status-banner err">
                  <span>{enhanceErr}</span>
                  <button className="btn sm" onClick={() => setTab('providers')}>
                    Check Provider
                  </button>
                </div>
              )}

              <div className="split-grid">
                <section className="pane">
                  <div className="pane-head">
                    <span>Rough Input</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {SAMPLE_PROMPTS[activeProfile.id] && (
                        <button
                          className="btn sm"
                          onClick={() => setInput(SAMPLE_PROMPTS[activeProfile.id])}
                        >
                          Try Sample
                        </button>
                      )}
                      {input && (
                        <button className="btn sm" onClick={() => setInput('')}>
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    className="editor"
                    placeholder={`Write a rough ${activeProfile.name} prompt... (Ctrl+Enter to enhance)`}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault()
                        runEnhance()
                      }
                    }}
                  />
                  <div
                    style={{
                      padding: '10px 14px',
                      borderTop: '1px solid var(--border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>
                      {input.length} chars · {activeProfile.description}
                    </span>
                    <button className="btn primary" onClick={runEnhance} disabled={enhancing || !input.trim()}>
                      {enhancing ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
                      {enhancing ? 'Enhancing...' : 'Enhance Prompt'}
                    </button>
                  </div>
                </section>

                <section className="pane">
                  <div className="pane-head">
                    <span>Enhanced Output ({activeProfile.name})</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        className={`btn sm ${showDiff ? 'primary' : ''}`}
                        onClick={() => setShowDiff((v) => !v)}
                        disabled={!output}
                      >
                        <GitCompare size={13} /> Diff
                      </button>
                      <button
                        className="btn sm"
                        disabled={!output}
                        onClick={async () => {
                          await window.promptforge.copyText(output)
                          setCopied(true)
                          setTimeout(() => setCopied(false), 1200)
                        }}
                      >
                        {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                  <div className="output-body">
                    {enhancing ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-muted)' }}>
                        <Loader2 size={16} className="spin" /> Forging your prompt...
                      </div>
                    ) : (
                      <DiffView original={input} enhanced={output} showDiff={showDiff} />
                    )}
                  </div>
                </section>
              </div>
            </>
          )}

          {tab === 'projects' && (
            <>
              <div className="page-header">
                <div>
                  <h1 className="page-title">Your Projects</h1>
                  <p className="page-subtitle">
                    PromptForge scans your PC to discover your apps, tech stack, folders, and git history — select one
                    so even short prompts like &ldquo;make the app better&rdquo; know exactly what you&apos;re building.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn" onClick={() => window.promptforge.addProjectFolder()}>
                    <FolderPlus size={14} /> Add Folder…
                  </button>
                  <button className="btn primary" onClick={handleScanProjects} disabled={scanningProjects}>
                    {scanningProjects ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
                    {scanningProjects ? 'Scanning PC...' : 'Scan My PC'}
                  </button>
                </div>
              </div>

              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Search size={14} />
                  <strong style={{ fontSize: 13 }}>Find Project Folder by Antigravity Session Name or ID</strong>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="field"
                    placeholder="Type session name (e.g. simpmusic best one) or Conversation ID (e.g. 336e2192)..."
                    value={convLookupId}
                    onChange={(e) => setConvLookupId(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleFindProjectByConvId()
                    }}
                  />
                  <button
                    className="btn primary"
                    style={{ whiteSpace: 'nowrap' }}
                    onClick={handleFindProjectByConvId}
                    disabled={convLookingUp || !convLookupId.trim()}
                  >
                    {convLookingUp ? <Loader2 size={14} className="spin" /> : <FolderGit2 size={14} />}
                    Find &amp; Select Project
                  </button>
                </div>
                {convLookupMsg && (
                  <div className={`status-banner ${convLookupMsg.ok ? 'ok' : 'err'}`} style={{ fontSize: 12 }}>
                    <span>{convLookupMsg.text}</span>
                    {convLookupMsg.ok && (
                      <button className="btn sm" onClick={() => setTab('enhance')}>
                        Open Studio
                      </button>
                    )}
                  </div>
                )}
              </div>

              {activeProject && (
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10, borderColor: 'var(--accent)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <FolderGit2 size={16} />
                      <strong style={{ fontSize: 15 }}>Active: {activeProject.name}</strong>
                      {activeProject.gitBranch && (
                        <span className="badge" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <GitBranch size={11} /> {activeProject.gitBranch}
                        </span>
                      )}
                      {activeProject.stack?.map((s) => (
                        <span key={s} className="badge">
                          {s}
                        </span>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        className="btn sm"
                        onClick={() => window.promptforge.openProjectFolder(activeProject.path)}
                        title="Open project folder in File Explorer"
                      >
                        <FolderOpen size={12} /> Open Folder
                      </button>
                      <button
                        className="btn sm"
                        onClick={() => window.promptforge.refreshProject(activeProject.id)}
                      >
                        <RefreshCw size={12} /> Refresh Context
                      </button>
                      <button
                        className="btn sm"
                        onClick={() => window.promptforge.updateConfig({ activeProjectId: null })}
                      >
                        Deselect
                      </button>
                    </div>
                  </div>
                  {activeProject.description && (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{activeProject.description}</div>
                  )}
                  <div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{activeProject.path}</div>
                  {activeProject.recentCommits?.length > 0 && (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      <strong style={{ color: 'var(--text)' }}>Recent Git History:</strong>
                      <ul style={{ margin: '4px 0 0 18px', padding: 0, lineHeight: 1.5 }}>
                        {activeProject.recentCommits.slice(0, 4).map((c, idx) => (
                          <li key={idx}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <input
                  className="field"
                  style={{ maxWidth: 320 }}
                  placeholder="Search discovered projects..."
                  value={projectQuery}
                  onChange={(e) => setProjectQuery(e.target.value)}
                />
                <span style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
                  {filteredProjects.length} project{filteredProjects.length === 1 ? '' : 's'} found
                </span>
              </div>

              {filteredProjects.length === 0 ? (
                <div className="card" style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                  No projects found yet. Click <strong>Scan My PC</strong> or <strong>Add Folder…</strong> to add a project.
                </div>
              ) : (
                <div className="provider-grid">
                  {filteredProjects.map((proj) => {
                    const isSelected = state.config.activeProjectId === proj.id
                    const projHistoryCount = state.history.filter((h) => h.projectId === proj.id).length
                    return (
                      <div key={proj.id} className={`provider-card ${isSelected ? 'selected' : ''}`}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <strong style={{ fontSize: 14 }}>{proj.name}</strong>
                          <button
                            className={`btn sm ${isSelected ? 'primary' : ''}`}
                            onClick={() =>
                              window.promptforge.updateConfig({
                                activeProjectId: isSelected ? null : proj.id,
                              })
                            }
                          >
                            {isSelected ? 'Active' : 'Select'}
                          </button>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                          {proj.stack?.map((s) => (
                            <span key={s} className="badge" style={{ fontSize: 10.5 }}>
                              {s}
                            </span>
                          ))}
                          {proj.olderCopiesCount ? (
                            <span className="free-pill" style={{ fontSize: 10 }}>
                              Latest ({proj.olderCopiesCount} older hidden)
                            </span>
                          ) : null}
                          {projHistoryCount > 0 && (
                            <span className="free-pill" style={{ fontSize: 10 }}>
                              {projHistoryCount} prompt{projHistoryCount === 1 ? '' : 's'}
                            </span>
                          )}
                        </div>
                        {proj.description && (
                          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                            {proj.description}
                          </p>
                        )}
                        <div
                          style={{
                            fontSize: 11,
                            color: 'var(--text-subtle)',
                            wordBreak: 'break-all',
                          }}
                        >
                          {proj.path}
                        </div>
                        <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 4 }}>
                          <button
                            className="btn sm"
                            onClick={() => {
                              window.promptforge.updateConfig({ activeProjectId: proj.id })
                              setTab('enhance')
                            }}
                          >
                            Use in Studio
                          </button>
                          <button
                            className="btn sm"
                            onClick={() => window.promptforge.openProjectFolder(proj.path)}
                            title="Open folder in File Explorer"
                          >
                            <FolderOpen size={12} />
                          </button>
                          <button
                            className="btn sm"
                            onClick={() => window.promptforge.refreshProject(proj.id)}
                            title="Rescan project metadata & git commits"
                          >
                            <RefreshCw size={12} />
                          </button>
                          <button
                            className="btn sm danger"
                            onClick={() => window.promptforge.removeProject(proj.id)}
                            title="Remove from list"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'antigravity' && (
            <>
              <div className="page-header">
                <div>
                  <h1 className="page-title">Antigravity Session &amp; ID Search</h1>
                  <p className="page-subtitle">
                    Search your Antigravity sessions by <strong>session name</strong> (including renamed chats) or{' '}
                    <strong>Conversation ID</strong>, and jump straight to the most recently updated project folder.
                  </p>
                </div>
                <button
                  className="btn"
                  onClick={async () => {
                    setAgLoading(true)
                    try {
                      setAgConversations(await window.promptforge.searchAntigravityConversations(agQuery, true))
                    } finally {
                      setAgLoading(false)
                    }
                  }}
                >
                  {agLoading ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Refresh
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input
                  className="field"
                  placeholder="Search by session name (e.g. simpmusic best one), Conversation ID, or project..."
                  value={agQuery}
                  onChange={(e) => setAgQuery(e.target.value)}
                />
                <span style={{ fontSize: 12, color: 'var(--text-subtle)', whiteSpace: 'nowrap' }}>
                  {agConversations.length} chat{agConversations.length === 1 ? '' : 's'}
                </span>
              </div>

              {agLoading && agConversations.length === 0 ? (
                <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-muted)' }}>
                  <Loader2 size={15} className="spin" /> Scanning local Antigravity conversations...
                </div>
              ) : agConversations.length === 0 ? (
                <div className="card" style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                  No matching Antigravity conversations found in <code>~/.gemini/antigravity/brain</code>.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {agConversations.map((conv) => {
                    const isLinked = state.config.activeConversationId === conv.id
                    return (
                      <div
                        key={conv.id}
                        className="card"
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                          borderColor: isLinked ? 'var(--accent)' : undefined,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 14 }}>{conv.title}</strong>
                            {conv.pinned && <span className="free-pill" style={{ fontSize: 10 }}>Pinned</span>}
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                            <button
                              className="btn sm"
                              onClick={async () => {
                                await window.promptforge.copyText(conv.id)
                                setCopiedId(conv.id)
                                setTimeout(() => setCopiedId(''), 1200)
                              }}
                            >
                              {copiedId === conv.id ? <Check size={12} /> : <Copy size={12} />}
                              {copiedId === conv.id ? 'Copied ID' : 'Copy ID'}
                            </button>
                            <button
                              className={`btn sm ${isLinked ? 'primary' : ''}`}
                              onClick={async () => {
                                if (isLinked) {
                                  await window.promptforge.updateConfig({ activeConversationId: null })
                                } else if (conv.primaryProject?.path) {
                                  await window.promptforge.selectProjectFromConversation(
                                    conv.id,
                                    conv.primaryProject.path,
                                  )
                                  setTab('enhance')
                                } else {
                                  await window.promptforge.updateConfig({ activeConversationId: conv.id })
                                  setTab('enhance')
                                }
                              }}
                            >
                              {isLinked ? 'Linked Context' : 'Use as Context'}
                            </button>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 11.5 }}>
                          <kbd>{conv.id}</kbd>
                          <span style={{ color: 'var(--text-subtle)' }}>
                            {conv.messageCount} turn{conv.messageCount === 1 ? '' : 's'}
                          </span>
                          {conv.updatedAt && (
                            <span style={{ color: 'var(--text-subtle)' }}>
                              Updated {new Date(conv.updatedAt).toLocaleString()}
                            </span>
                          )}
                          {conv.artifacts.length > 0 && (
                            <span className="badge">{conv.artifacts.length} artifact(s)</span>
                          )}
                        </div>

                        {conv.detectedProjects?.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 2 }}>
                            {conv.detectedProjects.map((dp) => (
                              <div
                                key={dp.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 8,
                                  padding: '7px 10px',
                                  borderRadius: 9,
                                  background: 'var(--bg-elevated)',
                                  border: '1px solid var(--border)',
                                }}
                              >
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                    <FolderGit2 size={13} />
                                    <strong style={{ fontSize: 12.5 }}>{dp.name}</strong>
                                    <span className="free-pill" style={{ fontSize: 10 }}>
                                      Most Recently Updated
                                    </span>
                                    {dp.stack.slice(0, 3).map((s) => (
                                      <span key={s} className="badge" style={{ fontSize: 10 }}>
                                        {s}
                                      </span>
                                    ))}
                                  </div>
                                  <span style={{ fontSize: 11, color: 'var(--text-subtle)', wordBreak: 'break-all' }}>
                                    {dp.path}
                                    {dp.lastUpdatedAt
                                      ? ` · Updated ${new Date(dp.lastUpdatedAt).toLocaleString()}`
                                      : ''}
                                    {dp.olderCopiesCount
                                      ? ` (${dp.olderCopiesCount} older copy${dp.olderCopiesCount === 1 ? '' : 'ies'} skipped)`
                                      : ''}
                                  </span>
                                </div>
                                <button
                                  className="btn sm primary"
                                  style={{ whiteSpace: 'nowrap' }}
                                  onClick={async () => {
                                    await window.promptforge.selectProjectFromConversation(conv.id, dp.path)
                                    setTab('enhance')
                                  }}
                                >
                                  Select Project
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        {conv.recentMessages.length > 1 && (
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            <strong>Latest message:</strong> {conv.recentMessages[conv.recentMessages.length - 1]}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'profiles' && (
            <>
              <div className="page-header">
                <div>
                  <h1 className="page-title">Prompt Profiles</h1>
                  <p className="page-subtitle">
                    Customize built-in Claude Code / Antigravity prompts or create your own reusable profiles.
                  </p>
                </div>
                <button
                  className="btn primary"
                  onClick={() =>
                    setEditingProfile({
                      name: '',
                      badge: 'Custom',
                      description: '',
                      systemPrompt: '',
                    })
                  }
                >
                  <Plus size={15} /> New Profile
                </button>
              </div>

              {editingProfile && (
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 160px', gap: 10 }}>
                    <label className="field-label">
                      Profile Name
                      <input
                        className="field"
                        value={editingProfile.name || ''}
                        onChange={(e) => setEditingProfile({ ...editingProfile, name: e.target.value })}
                        placeholder="e.g. React Refactor"
                      />
                    </label>
                    <label className="field-label">
                      Badge
                      <input
                        className="field"
                        value={editingProfile.badge || ''}
                        onChange={(e) => setEditingProfile({ ...editingProfile, badge: e.target.value })}
                        placeholder="AI Coding"
                      />
                    </label>
                  </div>
                  <label className="field-label">
                    Short Description
                    <input
                      className="field"
                      value={editingProfile.description || ''}
                      onChange={(e) => setEditingProfile({ ...editingProfile, description: e.target.value })}
                      placeholder="What does this profile optimize for?"
                    />
                  </label>
                  <label className="field-label">
                    System Instructions
                    <textarea
                      className="editor"
                      rows={6}
                      value={editingProfile.systemPrompt || ''}
                      onChange={(e) => setEditingProfile({ ...editingProfile, systemPrompt: e.target.value })}
                      placeholder="Describe how the AI should rewrite the user's prompt..."
                    />
                  </label>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    <button className="btn" onClick={() => setEditingProfile(null)}>
                      Cancel
                    </button>
                    <button
                      className="btn primary"
                      disabled={!editingProfile.name?.trim() || !editingProfile.systemPrompt?.trim()}
                      onClick={async () => {
                        await window.promptforge.upsertProfile(editingProfile)
                        setEditingProfile(null)
                      }}
                    >
                      Save Profile
                    </button>
                  </div>
                </div>
              )}

              <div className="provider-grid">
                {state.profiles.map((p) => (
                  <div key={p.id} className="provider-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <strong style={{ fontSize: 14 }}>{p.name}</strong>
                      <span className="badge">{p.badge}</span>
                    </div>
                    <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                      {p.description}
                    </p>
                    <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 6 }}>
                      <button className="btn sm" onClick={() => setEditingProfile(p)}>
                        Edit
                      </button>
                      <button
                        className="btn sm"
                        onClick={() => {
                          window.promptforge.updateConfig({ activeProfileId: p.id })
                          setTab('enhance')
                        }}
                      >
                        Use
                      </button>
                      {!p.builtin && (
                        <button
                          className="btn sm danger"
                          onClick={() => window.promptforge.deleteProfile(p.id)}
                          title="Delete custom profile"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'providers' && (
            <>
              <div className="page-header">
                <div>
                  <h1 className="page-title">Free AI Providers</h1>
                  <p className="page-subtitle">
                    Zero subscription, zero paywall. Run locally with Ollama, use free cloud tiers (Gemini / Groq /
                    OpenRouter), or use the instant offline formatter.
                  </p>
                </div>
                <button className="btn sm" onClick={scanOllama}>
                  <RefreshCw size={13} /> Detect Local Ollama
                </button>
              </div>

              <div className="provider-grid">
                {Object.entries(state.providerDefaults).map(([id, meta]) => {
                  const cfg = state.config.providers[id] || { baseUrl: meta.baseUrl, model: meta.model, apiKey: '' }
                  const isActive = state.config.activeProvider === id
                  const status = testResult[id]
                  return (
                    <div key={id} className={`provider-card ${isActive ? 'selected' : ''}`}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <strong style={{ fontSize: 14 }}>{meta.label}</strong>
                        <button
                          className={`btn sm ${isActive ? 'primary' : ''}`}
                          onClick={() => window.promptforge.updateConfig({ activeProvider: id })}
                        >
                          {isActive ? 'Active' : 'Select'}
                        </button>
                      </div>
                      <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                        {meta.note}
                      </p>

                      {id !== 'local-rules' && (
                        <>
                          {meta.needsKey && (
                            <label className="field-label">
                              API Key (paste key — activates automatically)
                              <input
                                type="password"
                                className="field"
                                value={cfg.apiKey || ''}
                                onChange={(e) => updateProviderField(id, 'apiKey', e.target.value)}
                                placeholder="Paste your free API key..."
                              />
                            </label>
                          )}
                          {meta.needsKey ? (
                            <details style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              <summary style={{ cursor: 'pointer', userSelect: 'none' }}>
                                Advanced (Model: <strong style={{ color: 'var(--text)' }}>{cfg.model}</strong>)
                              </summary>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                                <label className="field-label">
                                  Model
                                  <input
                                    className="field"
                                    value={cfg.model || ''}
                                    onChange={(e) => updateProviderField(id, 'model', e.target.value)}
                                  />
                                </label>
                                <label className="field-label">
                                  Base URL
                                  <input
                                    className="field"
                                    value={cfg.baseUrl || ''}
                                    onChange={(e) => updateProviderField(id, 'baseUrl', e.target.value)}
                                  />
                                </label>
                              </div>
                            </details>
                          ) : (
                            <>
                              <label className="field-label">
                                Model
                                {id === 'ollama' && ollamaModels.length > 0 ? (
                                  <select
                                    className="field"
                                    value={cfg.model || ollamaModels[0]}
                                    onChange={(e) => updateProviderField(id, 'model', e.target.value)}
                                  >
                                    {ollamaModels.map((m) => (
                                      <option key={m} value={m}>
                                        {m}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    className="field"
                                    value={cfg.model || ''}
                                    onChange={(e) => updateProviderField(id, 'model', e.target.value)}
                                  />
                                )}
                              </label>
                              <label className="field-label">
                                Base URL
                                <input
                                  className="field"
                                  value={cfg.baseUrl || ''}
                                  onChange={(e) => updateProviderField(id, 'baseUrl', e.target.value)}
                                />
                              </label>
                            </>
                          )}
                        </>
                      )}

                      {status && (
                        <div className={`status-banner ${status.ok ? 'ok' : 'err'}`} style={{ fontSize: 11.5 }}>
                          {status.message}
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 4 }}>
                        <button
                          className="btn sm"
                          disabled={status?.testing}
                          onClick={() => handleTestProvider(id)}
                        >
                          {status?.testing ? <Loader2 size={12} className="spin" /> : null} Test Connection
                        </button>
                        {meta.signupUrl && (
                          <button
                            className="btn sm"
                            onClick={() => window.promptforge.openExternal(meta.signupUrl)}
                          >
                            <ExternalLink size={12} /> Get Free Key
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )}

          {tab === 'history' && (
            <>
              <div className="page-header">
                <div>
                  <h1 className="page-title">History</h1>
                  <p className="page-subtitle">Your last 100 enhanced prompts, stored locally on your PC.</p>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="field"
                    style={{ width: 220 }}
                    placeholder="Search history..."
                    value={historyQuery}
                    onChange={(e) => setHistoryQuery(e.target.value)}
                  />
                  <button
                    className="btn danger"
                    disabled={state.history.length === 0}
                    onClick={() => window.promptforge.clearHistory()}
                  >
                    <Trash2 size={14} /> Clear All
                  </button>
                </div>
              </div>

              {filteredHistory.length === 0 ? (
                <div className="card" style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                  No history yet. Enhance a prompt in Studio or press <kbd>Ctrl+Shift+E</kbd> in Claude Code /
                  Antigravity.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {filteredHistory.map((item) => (
                    <div key={item.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="badge">{item.profileName}</span>
                          {item.projectName && <span className="free-pill">{item.projectName}</span>}
                          {item.targetApp && (
                            <span style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{item.targetApp}</span>
                          )}
                          <span style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>
                            {new Date(item.timestamp).toLocaleString()}
                          </span>
                        </div>
                        <button className="btn sm" onClick={() => window.promptforge.copyText(item.enhanced)}>
                          <Copy size={12} /> Copy Result
                        </button>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
                        <strong>Before:</strong> {item.original.slice(0, 180)}
                        {item.original.length > 180 ? '…' : ''}
                      </div>
                      <div style={{ fontSize: 13, whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{item.enhanced}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'settings' && (
            <>
              <div className="page-header">
                <div>
                  <h1 className="page-title">Settings</h1>
                  <p className="page-subtitle">
                    Updates, global hotkeys, AI coding app detection, and Windows startup.
                  </p>
                </div>
              </div>

              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <div>
                    <strong style={{ fontSize: 14 }}>App Updates</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      Current version: <strong style={{ color: 'var(--text)' }}>v{state.version}</strong> · Updates
                      download directly from GitHub Releases.
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn" onClick={handleCheckUpdates} disabled={checkingUpdate || installingUpdate}>
                      {checkingUpdate ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
                      {checkingUpdate ? 'Checking...' : 'Check for Updates'}
                    </button>
                    {updateInfo?.status === 'available' && updateInfo.downloadUrl && (
                      <button className="btn primary" onClick={handleInstallUpdate} disabled={installingUpdate}>
                        {installingUpdate ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
                        {installingUpdate
                          ? `Downloading ${updateProgress?.percent ?? 0}%`
                          : `Install v${updateInfo.latestVersion}`}
                      </button>
                    )}
                  </div>
                </div>

                {installingUpdate && updateProgress && (
                  <div
                    style={{
                      width: '100%',
                      height: 6,
                      borderRadius: 999,
                      background: 'var(--bg-hover)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${updateProgress.percent}%`,
                        height: '100%',
                        background: 'linear-gradient(90deg, var(--accent), var(--accent-2))',
                        transition: 'width 0.15s ease',
                      }}
                    />
                  </div>
                )}

                {updateErr && <div className="status-banner err">{updateErr}</div>}

                {updateInfo?.status === 'up-to-date' && !updateErr && (
                  <div className="status-banner ok">
                    <span>You&apos;re up to date on PromptForge v{state.version}.</span>
                  </div>
                )}

                {updateInfo?.status === 'available' && !updateErr && (
                  <div className="status-banner ok">
                    <span>
                      PromptForge <strong>v{updateInfo.latestVersion}</strong> is ready to install! Click{' '}
                      <strong>Install v{updateInfo.latestVersion}</strong> to download and update automatically.
                    </span>
                    {updateInfo.releaseUrl && (
                      <button
                        className="btn sm"
                        onClick={() => window.promptforge.openExternal(updateInfo.releaseUrl!)}
                      >
                        <ExternalLink size={12} /> Notes
                      </button>
                    )}
                  </div>
                )}

                <div className="toggle-row" style={{ paddingBottom: 0 }}>
                  <div>
                    <strong style={{ fontSize: 13 }}>Check for Updates Automatically on Startup</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      Shows an update badge in the titlebar whenever a newer GitHub release is available.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={state.config.autoCheckUpdates !== false}
                    onChange={(e) => window.promptforge.updateConfig({ autoCheckUpdates: e.target.checked })}
                  />
                </div>
              </div>

              <div className="card">
                <div className="toggle-row">
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Auto-Detect AI Coding Apps</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      Automatically selects <strong>Claude Code</strong> in terminals, <strong>Antigravity</strong> in
                      Antigravity, and <strong>Code</strong> in VS Code / Cursor.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={state.config.autoDetectCodingApp}
                    onChange={(e) => window.promptforge.updateConfig({ autoDetectCodingApp: e.target.checked })}
                  />
                </div>

                <div className="toggle-row">
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Minimize to System Tray on Close</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      Keep global hotkeys active in the background. Clicking the tray or desktop icon re-opens this
                      window.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={state.config.minimizeToTrayOnClose}
                    onChange={(e) => window.promptforge.updateConfig({ minimizeToTrayOnClose: e.target.checked })}
                  />
                </div>

                <div className="toggle-row">
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Start PromptForge with Windows</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      Launch automatically when you sign in to Windows.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={state.config.launchAtStartup}
                    onChange={(e) => window.promptforge.updateConfig({ launchAtStartup: e.target.checked })}
                  />
                </div>

                <div className="toggle-row">
                  <div style={{ flex: 1 }}>
                    <strong style={{ fontSize: 13.5 }}>Global Shortcuts</strong>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 10 }}>
                      <label className="field-label">
                        Quick Enhance Panel
                        <input
                          className="field"
                          value={state.config.shortcuts.togglePanel}
                          onChange={(e) =>
                            window.promptforge.updateConfig({
                              shortcuts: { ...state.config.shortcuts, togglePanel: e.target.value },
                            })
                          }
                        />
                      </label>
                      <label className="field-label">
                        Enhance Selected Text
                        <input
                          className="field"
                          value={state.config.shortcuts.enhanceSelection}
                          onChange={(e) =>
                            window.promptforge.updateConfig({
                              shortcuts: { ...state.config.shortcuts, enhanceSelection: e.target.value },
                            })
                          }
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  )
}
