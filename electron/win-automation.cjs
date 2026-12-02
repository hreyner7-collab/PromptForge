'use strict'

const { execFile } = require('node:child_process')

function runPowerShell(script, timeoutMs = 4000) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve('')
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { timeout: timeoutMs, windowsHide: true },
      (err, stdout) => {
        if (err) return resolve('')
        resolve(String(stdout || '').trim())
      },
    )
  })
}

async function getForegroundAppInfo() {
  const ps = `
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class FgWin {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Auto)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
}
"@
$h = [FgWin]::GetForegroundWindow()
$pidOut = [uint32]0
[void][FgWin]::GetWindowThreadProcessId($h, [ref]$pidOut)
$sb = New-Object System.Text.StringBuilder 256
[void][FgWin]::GetWindowText($h, $sb, 256)
$p = Get-Process -Id $pidOut -ErrorAction SilentlyContinue
@{ hwnd = "$($h.ToInt64())"; pid = $pidOut; processName = ($p.ProcessName + ".exe"); windowTitle = $sb.ToString() } | ConvertTo-Json -Compress
`
  const out = await runPowerShell(ps, 3500)
  try {
    return out ? JSON.parse(out) : null
  } catch {
    return null
  }
}

async function sendCopyShortcut() {
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
Start-Sleep -Milliseconds 70
[System.Windows.Forms.SendKeys]::SendWait('^c')
`
  await runPowerShell(ps, 2500)
}

async function focusAndPaste(targetHwnd) {
  const hwndNum = Number(targetHwnd) || 0
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinFocus {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
if (${hwndNum} -ne 0) {
  [void][WinFocus]::SetForegroundWindow([IntPtr]::new([int64]${hwndNum}))
  Start-Sleep -Milliseconds 90
}
[System.Windows.Forms.SendKeys]::SendWait('^v')
`
  await runPowerShell(ps, 3000)
}

module.exports = {
  getForegroundAppInfo,
  sendCopyShortcut,
  focusAndPaste,
}
