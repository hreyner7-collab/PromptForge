'use strict'

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')

const REPO = 'hreyner7-collab/PromptForge'
const LATEST_RELEASE_API = `https://api.github.com/repos/${REPO}/releases/latest`

function parseVersion(v) {
  return String(v || '0.0.0')
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((n) => parseInt(n, 10) || 0)
}

function compareVersions(a, b) {
  const pa = parseVersion(a)
  const pb = parseVersion(b)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0)
    if (diff !== 0) return diff > 0 ? 1 : -1
  }
  return 0
}

function parseLatestRelease(release, currentVersion) {
  const latestVersion = String(release?.tag_name || '').replace(/^v/i, '')
  const assets = Array.isArray(release?.assets) ? release.assets : []
  const exeAsset = assets.find(
    (a) => typeof a?.name === 'string' && /\.exe$/i.test(a.name) && typeof a?.browser_download_url === 'string',
  )
  const isNewer = Boolean(latestVersion && compareVersions(latestVersion, currentVersion) > 0)
  return {
    status: isNewer ? 'available' : 'up-to-date',
    currentVersion,
    latestVersion: latestVersion || currentVersion,
    releaseUrl: release?.html_url || `https://github.com/${REPO}/releases`,
    releaseNotes: String(release?.body || ''),
    assetName: exeAsset?.name || '',
    downloadUrl: exeAsset?.browser_download_url || '',
    assetSize: exeAsset?.size || 0,
  }
}

async function checkForUpdates(currentVersion) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12000)
  try {
    const res = await fetch(LATEST_RELEASE_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `PromptForge/${currentVersion}`,
      },
      signal: controller.signal,
    })
    if (!res.ok) {
      throw new Error(`GitHub returned HTTP ${res.status}`)
    }
    const data = await res.json()
    return parseLatestRelease(data, currentVersion)
  } catch (err) {
    return {
      status: 'error',
      currentVersion,
      latestVersion: currentVersion,
      error: err?.name === 'AbortError' ? 'Update check timed out.' : err?.message || String(err),
    }
  } finally {
    clearTimeout(timer)
  }
}

async function downloadUpdateInstaller(downloadUrl, assetName, onProgress) {
  if (!downloadUrl || !/^https:\/\/github\.com\//i.test(downloadUrl)) {
    throw new Error('Invalid update download URL.')
  }
  const safeName = path.basename(assetName || 'PromptForge-Setup-Update.exe').replace(/[^a-zA-Z0-9._-]/g, '_')
  const destPath = path.join(os.tmpdir(), safeName)

  const res = await fetch(downloadUrl, {
    headers: { 'User-Agent': 'PromptForge-Updater' },
    redirect: 'follow',
  })
  if (!res.ok || !res.body) {
    throw new Error(`Download failed (HTTP ${res.status})`)
  }

  const total = Number(res.headers.get('content-length')) || 0
  let received = 0
  const fileStream = fs.createWriteStream(destPath)
  const reader = res.body.getReader()

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      received += value.byteLength
      fileStream.write(Buffer.from(value))
      if (onProgress) {
        const percent = total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0
        onProgress({ received, total, percent })
      }
    }
    await new Promise((resolve, reject) => {
      fileStream.end((err) => (err ? reject(err) : resolve()))
    })
  } catch (err) {
    fileStream.destroy()
    try {
      fs.unlinkSync(destPath)
    } catch {
      /* ignore cleanup error */
    }
    throw err
  }

  const stat = fs.statSync(destPath)
  if (!stat.size) throw new Error('Downloaded installer is empty.')
  return destPath
}

function launchInstallerAndQuit(installerPath, app) {
  // Launch NSIS installer silently (/S) or interactive so Windows updates cleanly and restarts PromptForge
  const child = spawn(installerPath, [], {
    detached: true,
    stdio: 'ignore',
  })
  child.unref()
  setTimeout(() => {
    app.quit()
  }, 400)
}

module.exports = {
  compareVersions,
  parseLatestRelease,
  checkForUpdates,
  downloadUpdateInstaller,
  launchInstallerAndQuit,
}
