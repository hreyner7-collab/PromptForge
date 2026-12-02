'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { BUILTIN_PROFILES } = require('./profiles.cjs')
const { PROVIDER_DEFAULTS } = require('./providers.cjs')

function buildDefaultConfig() {
  const providers = {}
  for (const [id, info] of Object.entries(PROVIDER_DEFAULTS)) {
    providers[id] = {
      baseUrl: info.baseUrl,
      model: info.model,
      apiKey: '',
    }
  }
  return {
    theme: 'dark',
    activeProvider: 'local-rules',
    providers,
    activeProfileId: 'claude-code',
    promptDetail: 'detailed',
    activeProjectId: null,
    activeConversationId: null,
    projects: [],
    autoDetectCodingApp: true,
    autoCheckUpdates: true,
    launchAtStartup: false,
    minimizeToTrayOnClose: true,
    shortcuts: {
      togglePanel: 'CommandOrControl+Shift+U',
      enhanceSelection: 'CommandOrControl+Shift+E',
    },
    customProfiles: [],
    profileOverrides: {},
  }
}

class JsonStore {
  constructor(userDataDir) {
    this.dir = userDataDir
    this.configPath = path.join(userDataDir, 'config.json')
    this.historyPath = path.join(userDataDir, 'history.json')
    fs.mkdirSync(userDataDir, { recursive: true })
    this.config = this._loadConfig()
    this.history = this._loadHistory()
  }

  _loadConfig() {
    const defaults = buildDefaultConfig()
    try {
      if (!fs.existsSync(this.configPath)) return defaults
      const parsed = JSON.parse(fs.readFileSync(this.configPath, 'utf8'))
      const mergedProviders = Object.fromEntries(
        Object.keys(defaults.providers).map((k) => [
          k,
          { ...defaults.providers[k], ...(parsed.providers?.[k] || {}) },
        ]),
      )
      // Auto-migrate retired Groq default model to current active default
      if (mergedProviders.groq?.model === 'llama-3.3-70b-versatile') {
        mergedProviders.groq.model = defaults.providers.groq.model
      }
      return {
        ...defaults,
        ...parsed,
        shortcuts: { ...defaults.shortcuts, ...(parsed.shortcuts || {}) },
        providers: mergedProviders,
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        activeProjectId: parsed.activeProjectId || null,
        activeConversationId: parsed.activeConversationId || null,
        customProfiles: Array.isArray(parsed.customProfiles) ? parsed.customProfiles : [],
        profileOverrides: parsed.profileOverrides && typeof parsed.profileOverrides === 'object' ? parsed.profileOverrides : {},
      }
    } catch {
      return defaults
    }
  }

  _loadHistory() {
    try {
      if (!fs.existsSync(this.historyPath)) return []
      const parsed = JSON.parse(fs.readFileSync(this.historyPath, 'utf8'))
      return Array.isArray(parsed) ? parsed.slice(0, 100) : []
    } catch {
      return []
    }
  }

  _saveJson(filePath, data) {
    const tmp = `${filePath}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
    fs.renameSync(tmp, filePath)
  }

  getConfig() {
    return this.config
  }

  updateConfig(patch) {
    this.config = {
      ...this.config,
      ...patch,
      shortcuts: patch.shortcuts ? { ...this.config.shortcuts, ...patch.shortcuts } : this.config.shortcuts,
      providers: patch.providers
        ? Object.fromEntries(
            Object.keys(this.config.providers).map((k) => [
              k,
              { ...this.config.providers[k], ...(patch.providers[k] || {}) },
            ]),
          )
        : this.config.providers,
    }
    this._saveJson(this.configPath, this.config)
    return this.config
  }

  getAllProfiles() {
    const builtins = BUILTIN_PROFILES.map((p) => ({
      ...p,
      ...(this.config.profileOverrides?.[p.id] || {}),
      builtin: true,
    }))
    const customs = (this.config.customProfiles || []).map((p) => ({ ...p, builtin: false }))
    return [...builtins, ...customs]
  }

  getProfile(id) {
    return this.getAllProfiles().find((p) => p.id === id) || this.getAllProfiles()[0]
  }

  upsertProfile(profile) {
    if (!profile || !profile.name || !profile.systemPrompt) {
      throw new Error('Profile requires name and systemPrompt.')
    }
    const isBuiltin = BUILTIN_PROFILES.some((b) => b.id === profile.id)
    if (isBuiltin) {
      this.config.profileOverrides[profile.id] = {
        name: profile.name,
        description: profile.description || '',
        systemPrompt: profile.systemPrompt,
      }
    } else {
      const id = profile.id || `custom-${Date.now()}`
      const idx = this.config.customProfiles.findIndex((p) => p.id === id)
      const next = {
        id,
        name: profile.name,
        category: profile.category || 'custom',
        badge: profile.badge || 'Custom',
        description: profile.description || '',
        systemPrompt: profile.systemPrompt,
      }
      if (idx >= 0) this.config.customProfiles[idx] = next
      else this.config.customProfiles.push(next)
    }
    this._saveJson(this.configPath, this.config)
    return this.getAllProfiles()
  }

  deleteProfile(id) {
    if (BUILTIN_PROFILES.some((b) => b.id === id)) {
      delete this.config.profileOverrides[id]
    } else {
      this.config.customProfiles = this.config.customProfiles.filter((p) => p.id !== id)
      if (this.config.activeProfileId === id) {
        this.config.activeProfileId = 'claude-code'
      }
    }
    this._saveJson(this.configPath, this.config)
    return this.getAllProfiles()
  }

  getActiveProject() {
    if (!this.config.activeProjectId) return null
    return (this.config.projects || []).find((p) => p.id === this.config.activeProjectId) || null
  }

  setProjects(scannedProjects) {
    // Merge freshly scanned projects with any manually-added ones, deduping by id
    const byId = new Map()
    for (const p of scannedProjects || []) byId.set(p.id, p)
    for (const existing of this.config.projects || []) {
      if (existing.manual && !byId.has(existing.id)) byId.set(existing.id, existing)
    }
    this.config.projects = Array.from(byId.values()).sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0))
    if (this.config.activeProjectId && !byId.has(this.config.activeProjectId)) {
      this.config.activeProjectId = null
    }
    this._saveJson(this.configPath, this.config)
    return this.config.projects
  }

  upsertProject(project) {
    const list = (this.config.projects || []).filter((p) => p.id !== project.id)
    this.config.projects = [project, ...list]
    this._saveJson(this.configPath, this.config)
    return this.config.projects
  }

  removeProject(id) {
    this.config.projects = (this.config.projects || []).filter((p) => p.id !== id)
    if (this.config.activeProjectId === id) this.config.activeProjectId = null
    this._saveJson(this.configPath, this.config)
    return this.config.projects
  }

  getHistory() {
    return this.history
  }

  addHistory(entry) {
    const item = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    }
    this.history = [item, ...this.history].slice(0, 100)
    this._saveJson(this.historyPath, this.history)
    return item
  }

  clearHistory() {
    this.history = []
    this._saveJson(this.historyPath, this.history)
    return []
  }
}

module.exports = { JsonStore, buildDefaultConfig }
