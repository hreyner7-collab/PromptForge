'use strict'

const path = require('node:path')
const fs = require('node:fs')
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  globalShortcut,
  ipcMain,
  clipboard,
  shell,
  screen,
  dialog,
} = require('electron')

const { JsonStore } = require('./store.cjs')
const { PROVIDER_DEFAULTS, enhanceText, testProvider, listOllamaModels } = require('./providers.cjs')
const { detectProfileForApp } = require('./profiles.cjs')
const { getForegroundAppInfo, sendCopyShortcut, focusAndPaste } = require('./win-automation.cjs')
const { checkForUpdates, downloadUpdateInstaller, launchInstallerAndQuit } = require('./updater.cjs')
const {
  scanForProjects,
  inspectProject,
  matchProjectForWindow,
  getLatestClaudeCodeSession,
  buildProjectContextBlock,
} = require('./projects.cjs')
const {
  searchAntigravityConversations,
  getAntigravityConversation,
  buildConversationContextBlock,
} = require('./antigravity.cjs')

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

process.on('uncaughtException', (err) => {
  console.error('[PromptForge] Uncaught exception:', err)
})
process.on('unhandledRejection', (err) => {
  console.error('[PromptForge] Unhandled rejection:', err)
})

let store = null
let mainWindow = null
let panelWindow = null
let popoverWindow = null
let tray = null
let isQuitting = false
let lastTargetHwnd = 0

function getIconPath() {
  const candidates = [
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(process.resourcesPath || '', 'build', 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.ico'),
  ]
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p
  }
  return undefined
}

function getRendererUrl(hash) {
  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) return `${devUrl}#${hash}`
  const indexPath = path.join(__dirname, '..', 'dist', 'index.html')
  return `file://${indexPath.replace(/\\/g, '/')}#${hash}`
}

function getFullState() {
  return {
    version: app.getVersion(),
    config: store.getConfig(),
    profiles: store.getAllProfiles(),
    history: store.getHistory(),
    providerDefaults: PROVIDER_DEFAULTS,
  }
}

function broadcastState() {
  const state = getFullState()
  for (const win of [mainWindow, panelWindow, popoverWindow]) {
    if (win && !win.isDestroyed()) {
      win.webContents.send('pf:state-changed', state)
    }
  }
  rebuildTrayMenu()
}

function createMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    return mainWindow
  }

  mainWindow = new BrowserWindow({
    width: 1140,
    height: 750,
    minWidth: 880,
    minHeight: 600,
    frame: false,
    backgroundColor: '#09090f',
    title: 'PromptForge',
    icon: getIconPath(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  mainWindow.loadURL(getRendererUrl('main'))
  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
    mainWindow.focus()
  })

  mainWindow.on('close', (event) => {
    if (!isQuitting && store.getConfig().minimizeToTrayOnClose) {
      event.preventDefault()
      mainWindow.hide()
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  return mainWindow
}

function createPanelWindow() {
  if (panelWindow && !panelWindow.isDestroyed()) return panelWindow

  panelWindow = new BrowserWindow({
    width: 700,
    height: 460,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#00000000',
    icon: getIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  panelWindow.loadURL(getRendererUrl('panel'))
  panelWindow.on('blur', () => {
    if (panelWindow && !panelWindow.isDestroyed() && panelWindow.isVisible()) {
      panelWindow.hide()
    }
  })
  panelWindow.on('closed', () => {
    panelWindow = null
  })
  return panelWindow
}

function createPopoverWindow() {
  if (popoverWindow && !popoverWindow.isDestroyed()) return popoverWindow

  popoverWindow = new BrowserWindow({
    width: 620,
    height: 430,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#00000000',
    icon: getIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  popoverWindow.loadURL(getRendererUrl('popover'))
  popoverWindow.on('closed', () => {
    popoverWindow = null
  })
  return popoverWindow
}

function positionWindowNearCursor(win, width, height) {
  const cursor = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(cursor)
  const { x: dx, y: dy, width: dw, height: dh } = display.workArea
  let x = Math.round(cursor.x - width / 2)
  let y = Math.round(cursor.y - height / 2)
  x = Math.max(dx + 16, Math.min(x, dx + dw - width - 16))
  y = Math.max(dy + 16, Math.min(y, dy + dh - height - 16))
  win.setBounds({ x, y, width, height })
}

async function toggleQuickPanel() {
  const win = createPanelWindow()
  if (win.isVisible()) {
    win.hide()
    return
  }

  const fg = await getForegroundAppInfo()
  lastTargetHwnd = Number(fg?.hwnd) || 0
  const cfg = store.getConfig()
  const suggestedProfileId = cfg.autoDetectCodingApp
    ? detectProfileForApp(fg, cfg.activeProfileId)
    : cfg.activeProfileId

  // Auto-select matching project folder & session based on active window
  if (cfg.autoDetectCodingApp && fg) {
    const matched = matchProjectForWindow(fg, cfg.projects || [], searchAntigravityConversations(''))
    if (matched.project) {
      if (!(cfg.projects || []).some((p) => p.id === matched.project.id)) {
        store.upsertProject(matched.project)
      }
      store.updateConfig({
        activeProjectId: matched.project.id,
        ...(matched.conversation ? { activeConversationId: matched.conversation.id } : {}),
      })
      broadcastState()
    } else if (matched.conversation) {
      store.updateConfig({ activeConversationId: matched.conversation.id })
      broadcastState()
    }
  }

  const cursor = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(cursor)
  const { x: dx, y: dy, width: dw, height: dh } = display.workArea
  const w = 700
  const h = 460
  win.setBounds({
    x: Math.round(dx + (dw - w) / 2),
    y: Math.round(dy + Math.max(48, (dh - h) / 3)),
    width: w,
    height: h,
  })
  win.show()
  win.focus()
  win.webContents.send('pf:panel-focus', {
    suggestedProfileId,
    targetApp: fg?.processName || '',
    targetHwnd: lastTargetHwnd,
  })
}

async function enhanceSelectedTextFlow() {
  const fg = await getForegroundAppInfo()
  lastTargetHwnd = Number(fg?.hwnd) || 0

  const previousClipboard = clipboard.readText()
  const sentinel = `__PF_SENTINEL_${Date.now()}__`
  clipboard.writeText(sentinel)

  await sendCopyShortcut()
  await new Promise((r) => setTimeout(r, 150))

  let selected = clipboard.readText()
  if (!selected || selected === sentinel) {
    // Restore original clipboard and open quick panel so user can paste/type
    clipboard.writeText(previousClipboard)
    await toggleQuickPanel()
    return
  }
  // Restore user's original clipboard right away
  clipboard.writeText(previousClipboard)

  const cfg = store.getConfig()
  const profileId = cfg.autoDetectCodingApp
    ? detectProfileForApp(fg, cfg.activeProfileId)
    : cfg.activeProfileId
  const profile = store.getProfile(profileId)

  // Auto-detect matching project & session for the active window (Antigravity / Claude Code / IDE)
  let activeProject = store.getActiveProject()
  let activeConv = cfg.activeConversationId ? getAntigravityConversation(cfg.activeConversationId) : null
  let claudeSessionBlock = ''
  if (cfg.autoDetectCodingApp && fg) {
    const matched = matchProjectForWindow(fg, cfg.projects || [], searchAntigravityConversations(''))
    if (matched.project) {
      activeProject = matched.project
      if (!(cfg.projects || []).some((p) => p.id === matched.project.id)) store.upsertProject(matched.project)
      store.updateConfig({ activeProjectId: matched.project.id })
    }
    if (matched.conversation) {
      activeConv = matched.conversation
      store.updateConfig({ activeConversationId: matched.conversation.id })
    }
    if (matched.appType === 'claude-code') {
      const cc = getLatestClaudeCodeSession(activeProject?.path)
      if (cc?.recentPrompts?.length) {
        claudeSessionBlock = `\nRECENT CLAUDE CODE SESSION CONTEXT:\n${cc.recentPrompts.map((p) => `- ${p}`).join('\n')}`
      }
    }
  }

  const projectContext = [
    activeProject ? buildProjectContextBlock(activeProject, store.getHistory()) : '',
    activeConv ? buildConversationContextBlock(activeConv) : '',
    claudeSessionBlock,
  ]
    .filter(Boolean)
    .join('\n')

  const pop = createPopoverWindow()
  positionWindowNearCursor(pop, 620, 430)
  pop.show()
  pop.focus()

  const payload = {
    status: 'loading',
    original: selected,
    enhanced: '',
    error: '',
    profileId: profile.id,
    projectName: activeProject?.name || '',
    targetApp: fg?.processName || '',
    targetHwnd: lastTargetHwnd,
  }
  pop.webContents.send('pf:popover-data', payload)

  try {
    const out = await enhanceText({
      text: selected,
      profile,
      providerConfig: cfg,
      project: activeProject,
      projectContext,
    })
    store.addHistory({
      original: selected,
      enhanced: out.result,
      profileId: profile.id,
      profileName: profile.name,
      providerId: out.providerId,
      model: out.model,
      projectId: activeProject?.id || null,
      projectName: activeProject?.name || '',
      targetApp: fg?.processName || '',
    })
    broadcastState()
    if (!pop.isDestroyed()) {
      pop.webContents.send('pf:popover-data', {
        ...payload,
        status: 'done',
        enhanced: out.result,
        providerId: out.providerId,
        model: out.model,
      })
    }
  } catch (err) {
    if (!pop.isDestroyed()) {
      pop.webContents.send('pf:popover-data', {
        ...payload,
        status: 'error',
        error: err?.message || String(err),
      })
    }
  }
}

function registerShortcuts() {
  globalShortcut.unregisterAll()
  const { togglePanel, enhanceSelection } = store.getConfig().shortcuts
  if (togglePanel) {
    try {
      globalShortcut.register(togglePanel, () => {
        toggleQuickPanel()
      })
    } catch (err) {
      console.warn('[PromptForge] Failed to register togglePanel shortcut:', err.message)
    }
  }
  if (enhanceSelection) {
    try {
      globalShortcut.register(enhanceSelection, () => {
        enhanceSelectedTextFlow()
      })
    } catch (err) {
      console.warn('[PromptForge] Failed to register enhanceSelection shortcut:', err.message)
    }
  }
}

function rebuildTrayMenu() {
  if (!tray) return
  const cfg = store.getConfig()
  const profiles = store.getAllProfiles()
  const menu = Menu.buildFromTemplate([
    {
      label: 'Open PromptForge',
      click: () => createMainWindow(),
    },
    {
      label: `Quick Enhance Panel (${cfg.shortcuts.togglePanel.replace('CommandOrControl', 'Ctrl')})`,
      click: () => toggleQuickPanel(),
    },
    {
      label: `Enhance Selected Text (${cfg.shortcuts.enhanceSelection.replace('CommandOrControl', 'Ctrl')})`,
      click: () => enhanceSelectedTextFlow(),
    },
    { type: 'separator' },
    {
      label: 'Active Profile',
      submenu: profiles.map((p) => ({
        label: p.name,
        type: 'radio',
        checked: cfg.activeProfileId === p.id,
        click: () => {
          store.updateConfig({ activeProfileId: p.id })
          broadcastState()
        },
      })),
    },
    { type: 'separator' },
    {
      label: 'Quit PromptForge',
      click: () => {
        isQuitting = true
        app.quit()
      },
    },
  ])
  tray.setContextMenu(menu)
}

function createTray() {
  const iconPath = getIconPath()
  const image = iconPath
    ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
    : nativeImage.createEmpty()
  tray = new Tray(image)
  tray.setToolTip('PromptForge — Free AI Prompt Enhancer')
  tray.on('click', () => createMainWindow())
  tray.on('double-click', () => createMainWindow())
  rebuildTrayMenu()
}

function setupIpc() {
  ipcMain.handle('pf:get-state', () => getFullState())

  ipcMain.handle('pf:update-config', (_e, patch) => {
    const next = store.updateConfig(patch || {})
    if (patch?.shortcuts) registerShortcuts()
    if (typeof patch?.launchAtStartup === 'boolean' && app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: patch.launchAtStartup })
    }
    broadcastState()
    return next
  })

  ipcMain.handle('pf:upsert-profile', (_e, profile) => {
    const list = store.upsertProfile(profile)
    broadcastState()
    return list
  })

  ipcMain.handle('pf:delete-profile', (_e, id) => {
    const list = store.deleteProfile(id)
    broadcastState()
    return list
  })

  ipcMain.handle('pf:enhance', async (_e, { text, profileId, targetApp, projectId }) => {
    const cfg = store.getConfig()
    const profile = store.getProfile(profileId || cfg.activeProfileId)
    const activeProject =
      projectId === null
        ? null
        : projectId
          ? (cfg.projects || []).find((p) => p.id === projectId) || null
          : store.getActiveProject()
    const activeConv = cfg.activeConversationId ? getAntigravityConversation(cfg.activeConversationId) : null
    const projectContext = [
      activeProject ? buildProjectContextBlock(activeProject, store.getHistory()) : '',
      activeConv ? buildConversationContextBlock(activeConv) : '',
    ]
      .filter(Boolean)
      .join('\n')

    const out = await enhanceText({
      text,
      profile,
      providerConfig: cfg,
      project: activeProject,
      projectContext,
    })
    store.addHistory({
      original: text,
      enhanced: out.result,
      profileId: profile.id,
      profileName: profile.name,
      providerId: out.providerId,
      model: out.model,
      projectId: activeProject?.id || null,
      projectName: activeProject?.name || '',
      targetApp: targetApp || 'PromptForge Studio',
    })
    broadcastState()
    return {
      enhanced: out.result,
      profileId: profile.id,
      profileName: profile.name,
      providerId: out.providerId,
      model: out.model,
      projectName: activeProject?.name || '',
    }
  })

  ipcMain.handle('pf:scan-projects', () => {
    const scanned = scanForProjects()
    const list = store.setProjects(scanned)
    broadcastState()
    return list
  })

  ipcMain.handle('pf:add-project-folder', async () => {
    const res = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Select Project Folder',
      properties: ['openDirectory'],
    })
    if (res.canceled || !res.filePaths?.[0]) return null
    const info = inspectProject(res.filePaths[0])
    if (!info) return null
    info.manual = true
    store.upsertProject(info)
    store.updateConfig({ activeProjectId: info.id })
    broadcastState()
    return info
  })

  ipcMain.handle('pf:refresh-project', (_e, id) => {
    const existing = (store.getConfig().projects || []).find((p) => p.id === id)
    if (!existing) return null
    const fresh = inspectProject(existing.path)
    if (!fresh) return null
    if (existing.manual) fresh.manual = true
    store.upsertProject(fresh)
    broadcastState()
    return fresh
  })

  ipcMain.handle('pf:remove-project', (_e, id) => {
    const list = store.removeProject(id)
    broadcastState()
    return list
  })

  ipcMain.handle('pf:open-project-folder', async (_e, dirPath) => {
    if (!dirPath || typeof dirPath !== 'string' || !fs.existsSync(dirPath)) return false
    const err = await shell.openPath(dirPath)
    return !err
  })

  ipcMain.handle('pf:search-ag-conversations', (_e, query, forceRefresh) => {
    return searchAntigravityConversations(query, { forceRefresh: Boolean(forceRefresh) })
  })

  ipcMain.handle('pf:get-ag-conversation', (_e, id) => {
    return getAntigravityConversation(id)
  })

  ipcMain.handle('pf:select-project-from-conversation', (_e, { conversationId, projectPath }) => {
    const conv = conversationId
      ? getAntigravityConversation(conversationId) || searchAntigravityConversations(conversationId, { limit: 1 })[0]
      : null
    const targetPath = projectPath || conv?.primaryProject?.path
    if (!targetPath) {
      return {
        ok: false,
        error: conv
          ? 'No project folder path was found inside that Antigravity conversation.'
          : 'No matching Antigravity conversation found for that ID.',
      }
    }
    const info = inspectProject(targetPath)
    if (!info) {
      return { ok: false, error: `Project folder not found on disk: ${targetPath}` }
    }
    info.manual = true
    store.upsertProject(info)
    store.updateConfig({
      activeProjectId: info.id,
      activeConversationId: conv?.id || null,
    })
    broadcastState()
    return { ok: true, project: info, conversation: conv }
  })

  ipcMain.handle('pf:test-provider', async (_e, { providerId, cfg }) => {
    return testProvider(providerId, cfg)
  })

  ipcMain.handle('pf:list-ollama-models', async (_e, baseUrl) => {
    return listOllamaModels(baseUrl)
  })

  ipcMain.handle('pf:clear-history', () => {
    const res = store.clearHistory()
    broadcastState()
    return res
  })

  ipcMain.handle('pf:copy-text', (_e, text) => {
    clipboard.writeText(String(text || ''))
    return true
  })

  ipcMain.handle('pf:replace-in-target', async (_e, { text, targetHwnd }) => {
    const hwnd = Number(targetHwnd) || lastTargetHwnd
    const prev = clipboard.readText()
    clipboard.writeText(String(text || ''))
    if (popoverWindow && !popoverWindow.isDestroyed()) popoverWindow.hide()
    if (panelWindow && !panelWindow.isDestroyed()) panelWindow.hide()
    await focusAndPaste(hwnd)
    setTimeout(() => {
      clipboard.writeText(prev)
    }, 350)
    return true
  })

  ipcMain.handle('pf:open-external', (_e, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      shell.openExternal(url)
    }
  })

  ipcMain.handle('pf:check-for-updates', async () => {
    return checkForUpdates(app.getVersion())
  })

  ipcMain.handle('pf:install-update', async (event, { downloadUrl, assetName }) => {
    const installerPath = await downloadUpdateInstaller(downloadUrl, assetName, (progress) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('pf:update-progress', progress)
      }
    })
    isQuitting = true
    launchInstallerAndQuit(installerPath, app)
    return { ok: true, installerPath }
  })

  ipcMain.handle('pf:open-main-window', (_e, tab) => {
    const win = createMainWindow()
    if (tab) {
      setTimeout(() => {
        if (win && !win.isDestroyed()) win.webContents.send('pf:navigate-tab', tab)
      }, 150)
    }
  })

  ipcMain.handle('pf:window-control', (event, action) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win || win.isDestroyed()) return
    if (action === 'minimize') win.minimize()
    else if (action === 'maximize') {
      if (win.isMaximized()) win.unmaximize()
      else win.maximize()
    } else if (action === 'close') {
      if (win === panelWindow || win === popoverWindow) win.hide()
      else win.close()
    } else if (action === 'hide') {
      win.hide()
    }
  })
}

app.on('second-instance', () => {
  // Always surface and focus the main window when launched again!
  createMainWindow()
})

app.whenReady().then(async () => {
  store = new JsonStore(app.getPath('userData'))

  // On first run, auto-upgrade default provider to Ollama if it's already running locally with a model
  if (store.getConfig().activeProvider === 'local-rules') {
    const ollama = await listOllamaModels(store.getConfig().providers.ollama.baseUrl)
    if (ollama.ok && ollama.models.length > 0) {
      store.updateConfig({
        activeProvider: 'ollama',
        providers: {
          ollama: { model: ollama.models[0] },
        },
      })
    }
  }

  setupIpc()
  createTray()
  createMainWindow()
  createPanelWindow()
  createPopoverWindow()
  registerShortcuts()

  // Auto-discover coding projects on first launch (non-blocking)
  if (!store.getConfig().projects?.length) {
    setTimeout(() => {
      try {
        const scanned = scanForProjects()
        if (scanned.length) {
          store.setProjects(scanned)
          broadcastState()
        }
      } catch {
        /* ignore background scan error */
      }
    }, 1200)
  }

  if (store.getConfig().autoCheckUpdates !== false) {
    setTimeout(async () => {
      const info = await checkForUpdates(app.getVersion())
      if (info.status === 'available' && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('pf:update-available', info)
      }
    }, 5000)
  }
})

app.on('before-quit', () => {
  isQuitting = true
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
})

app.on('window-all-closed', () => {
  // Keep alive in system tray on Windows
})
