'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('promptforge', {
  getState: () => ipcRenderer.invoke('pf:get-state'),
  updateConfig: (patch) => ipcRenderer.invoke('pf:update-config', patch),
  upsertProfile: (profile) => ipcRenderer.invoke('pf:upsert-profile', profile),
  deleteProfile: (id) => ipcRenderer.invoke('pf:delete-profile', id),
  enhance: (payload) => ipcRenderer.invoke('pf:enhance', payload),
  testProvider: (providerId, cfg) => ipcRenderer.invoke('pf:test-provider', { providerId, cfg }),
  listOllamaModels: (baseUrl) => ipcRenderer.invoke('pf:list-ollama-models', baseUrl),
  clearHistory: () => ipcRenderer.invoke('pf:clear-history'),
  copyText: (text) => ipcRenderer.invoke('pf:copy-text', text),
  replaceInTarget: (text, targetHwnd) => ipcRenderer.invoke('pf:replace-in-target', { text, targetHwnd }),
  openExternal: (url) => ipcRenderer.invoke('pf:open-external', url),
  scanProjects: () => ipcRenderer.invoke('pf:scan-projects'),
  addProjectFolder: () => ipcRenderer.invoke('pf:add-project-folder'),
  refreshProject: (id) => ipcRenderer.invoke('pf:refresh-project', id),
  removeProject: (id) => ipcRenderer.invoke('pf:remove-project', id),
  openProjectFolder: (dirPath) => ipcRenderer.invoke('pf:open-project-folder', dirPath),
  searchAntigravityConversations: (query, forceRefresh) =>
    ipcRenderer.invoke('pf:search-ag-conversations', query, Boolean(forceRefresh)),
  getAntigravityConversation: (id) => ipcRenderer.invoke('pf:get-ag-conversation', id),
  selectProjectFromConversation: (conversationId, projectPath) =>
    ipcRenderer.invoke('pf:select-project-from-conversation', { conversationId, projectPath }),
  checkForUpdates: () => ipcRenderer.invoke('pf:check-for-updates'),
  installUpdate: (downloadUrl, assetName) => ipcRenderer.invoke('pf:install-update', { downloadUrl, assetName }),
  windowControl: (action) => ipcRenderer.invoke('pf:window-control', action),
  openMainWindow: (tab) => ipcRenderer.invoke('pf:open-main-window', tab),
  onUpdateProgress: (cb) => {
    const handler = (_e, data) => cb(data)
    ipcRenderer.on('pf:update-progress', handler)
    return () => ipcRenderer.removeListener('pf:update-progress', handler)
  },
  onUpdateAvailable: (cb) => {
    const handler = (_e, data) => cb(data)
    ipcRenderer.on('pf:update-available', handler)
    return () => ipcRenderer.removeListener('pf:update-available', handler)
  },
  onPopoverData: (cb) => {
    const handler = (_e, data) => cb(data)
    ipcRenderer.on('pf:popover-data', handler)
    return () => ipcRenderer.removeListener('pf:popover-data', handler)
  },
  onStateChanged: (cb) => {
    const handler = (_e, data) => cb(data)
    ipcRenderer.on('pf:state-changed', handler)
    return () => ipcRenderer.removeListener('pf:state-changed', handler)
  },
  onNavigateTab: (cb) => {
    const handler = (_e, tab) => cb(tab)
    ipcRenderer.on('pf:navigate-tab', handler)
    return () => ipcRenderer.removeListener('pf:navigate-tab', handler)
  },
  onPanelFocus: (cb) => {
    const handler = (_e, payload) => cb(payload)
    ipcRenderer.on('pf:panel-focus', handler)
    return () => ipcRenderer.removeListener('pf:panel-focus', handler)
  },
})
