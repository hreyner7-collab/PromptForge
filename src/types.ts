export interface Profile {
  id: string
  name: string
  category: string
  badge: string
  description: string
  systemPrompt: string
  builtin?: boolean
}

export interface ProviderEntry {
  baseUrl: string
  model: string
  apiKey: string
}

export interface ProviderMeta {
  label: string
  baseUrl: string
  model: string
  needsKey: boolean
  signupUrl: string
  note: string
}

export interface ProjectInfo {
  id: string
  name: string
  folderName: string
  path: string
  description: string
  stack: string[]
  keyFolders: string[]
  scripts: string[]
  gitBranch: string
  recentCommits: string[]
  lastScannedAt: string
  lastUpdatedAt?: string
  mtimeMs: number
  olderCopiesCount?: number
  manual?: boolean
}

export interface DetectedProjectRef {
  id: string
  name: string
  path: string
  stack: string[]
  mtimeMs?: number
  lastUpdatedAt?: string
  olderCopiesCount?: number
  hits: number
}

export interface AntigravityConversation {
  id: string
  title: string
  sessionName?: string
  pinned?: boolean
  createdAt: string
  updatedAt: string
  mtimeMs: number
  messageCount: number
  recentMessages: string[]
  artifacts: string[]
  detectedProjects: DetectedProjectRef[]
  primaryProject: DetectedProjectRef | null
  path: string
}

export interface AppConfig {
  theme: 'dark' | 'light'
  activeProvider: string
  providers: Record<string, ProviderEntry>
  activeProfileId: string
  promptDetail?: 'concise' | 'detailed' | 'deep'
  activeProjectId: string | null
  activeConversationId: string | null
  projects: ProjectInfo[]
  autoDetectCodingApp: boolean
  autoCheckUpdates: boolean
  launchAtStartup: boolean
  minimizeToTrayOnClose: boolean
  shortcuts: {
    togglePanel: string
    enhanceSelection: string
  }
  customProfiles: Profile[]
  profileOverrides: Record<string, Partial<Profile>>
}

export interface HistoryItem {
  id: string
  timestamp: string
  original: string
  enhanced: string
  profileId: string
  profileName: string
  providerId: string
  model: string
  projectId?: string | null
  projectName?: string
  targetApp?: string
}

export interface AppState {
  version: string
  config: AppConfig
  profiles: Profile[]
  history: HistoryItem[]
  providerDefaults: Record<string, ProviderMeta>
}

export interface PopoverData {
  status: 'loading' | 'done' | 'error'
  original: string
  enhanced: string
  error: string
  profileId: string
  projectName?: string
  targetApp: string
  targetHwnd: number
  providerId?: string
  model?: string
}

export interface PanelFocusData {
  suggestedProfileId: string
  targetApp: string
  targetHwnd: number
}

export interface UpdateInfo {
  status: 'available' | 'up-to-date' | 'error'
  currentVersion: string
  latestVersion: string
  releaseUrl?: string
  releaseNotes?: string
  assetName?: string
  downloadUrl?: string
  assetSize?: number
  error?: string
}

export interface UpdateProgress {
  received: number
  total: number
  percent: number
}

declare global {
  interface Window {
    promptforge: {
      getState: () => Promise<AppState>
      updateConfig: (patch: Partial<AppConfig>) => Promise<AppConfig>
      upsertProfile: (profile: Partial<Profile>) => Promise<Profile[]>
      deleteProfile: (id: string) => Promise<Profile[]>
      enhance: (payload: { text: string; profileId?: string; targetApp?: string; projectId?: string | null }) => Promise<{
        enhanced: string
        profileId: string
        profileName: string
        providerId: string
        model: string
        projectName?: string
      }>
      scanProjects: () => Promise<ProjectInfo[]>
      addProjectFolder: () => Promise<ProjectInfo | null>
      refreshProject: (id: string) => Promise<ProjectInfo | null>
      removeProject: (id: string) => Promise<ProjectInfo[]>
      openProjectFolder: (dirPath: string) => Promise<boolean>
      searchAntigravityConversations: (query?: string, forceRefresh?: boolean) => Promise<AntigravityConversation[]>
      getAntigravityConversation: (id: string) => Promise<AntigravityConversation | null>
      selectProjectFromConversation: (
        conversationId: string,
        projectPath?: string,
      ) => Promise<{ ok: boolean; error?: string; project?: ProjectInfo; conversation?: AntigravityConversation }>
      testProvider: (
        providerId: string,
        cfg: ProviderEntry,
      ) => Promise<{ ok: boolean; latencyMs: number; message: string; models?: string[] }>
      listOllamaModels: (baseUrl?: string) => Promise<{ ok: boolean; models: string[]; error?: string }>
      clearHistory: () => Promise<HistoryItem[]>
      copyText: (text: string) => Promise<boolean>
      replaceInTarget: (text: string, targetHwnd?: number) => Promise<boolean>
      openExternal: (url: string) => Promise<void>
      checkForUpdates: () => Promise<UpdateInfo>
      installUpdate: (downloadUrl: string, assetName: string) => Promise<{ ok: boolean; installerPath: string }>
      windowControl: (action: 'minimize' | 'maximize' | 'close' | 'hide') => Promise<void>
      openMainWindow: (tab?: string) => Promise<void>
      onUpdateProgress: (cb: (data: UpdateProgress) => void) => () => void
      onUpdateAvailable: (cb: (data: UpdateInfo) => void) => () => void
      onPopoverData: (cb: (data: PopoverData) => void) => () => void
      onStateChanged: (cb: (state: AppState) => void) => () => void
      onNavigateTab: (cb: (tab: string) => void) => () => void
      onPanelFocus: (cb: (data: PanelFocusData) => void) => () => void
    }
  }
}
