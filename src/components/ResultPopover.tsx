import React, { useEffect, useState } from 'react'
import { Sparkles, Check, Copy, CornerDownLeft, X, Loader2, GitCompare } from 'lucide-react'
import type { AppState, PopoverData } from '../types'
import { DiffView } from './DiffView'

interface ResultPopoverProps {
  state: AppState
}

export const ResultPopover: React.FC<ResultPopoverProps> = ({ state }) => {
  const [data, setData] = useState<PopoverData>({
    status: 'loading',
    original: '',
    enhanced: '',
    error: '',
    profileId: state.config.activeProfileId,
    targetApp: '',
    targetHwnd: 0,
  })
  const [showDiff, setShowDiff] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const off = window.promptforge.onPopoverData((incoming) => {
      setData(incoming)
      setCopied(false)
    })
    return off
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        window.promptforge.windowControl('hide')
      } else if (e.key === 'Enter' && data.status === 'done' && data.enhanced) {
        e.preventDefault()
        window.promptforge.replaceInTarget(data.enhanced, data.targetHwnd)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [data])

  const rerunWithProfile = async (nextProfileId: string) => {
    setData((prev) => ({ ...prev, profileId: nextProfileId, status: 'loading', error: '' }))
    try {
      const res = await window.promptforge.enhance({
        text: data.original,
        profileId: nextProfileId,
        targetApp: data.targetApp,
      })
      setData((prev) => ({
        ...prev,
        status: 'done',
        enhanced: res.enhanced,
        providerId: res.providerId,
        model: res.model,
      }))
    } catch (err: any) {
      setData((prev) => ({
        ...prev,
        status: 'error',
        error: err?.message || String(err),
      }))
    }
  }

  return (
    <div className="floating-shell">
      <div className="floating-card">
        <div className="floating-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div className="brand-mark" style={{ width: 22, height: 22 }}>
              <Sparkles size={13} />
            </div>
            <strong style={{ fontSize: 13 }}>Enhanced Selection</strong>
            {data.projectName && <span className="badge">{data.projectName}</span>}
            {data.targetApp && <span className="badge">{data.targetApp.replace(/\.exe$/i, '')}</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <select
              className="field"
              style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
              value={data.profileId}
              onChange={(e) => rerunWithProfile(e.target.value)}
            >
              {state.profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              className={`btn sm ${showDiff ? 'primary' : ''}`}
              onClick={() => setShowDiff((v) => !v)}
              title="Toggle word diff"
            >
              <GitCompare size={13} /> Diff
            </button>
            <button className="win-btn" onClick={() => window.promptforge.windowControl('hide')}>
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="output-body" style={{ flex: 1 }}>
          {data.status === 'loading' ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, color: 'var(--text-muted)' }}>
              <Loader2 size={16} className="spin" /> Forging enhanced prompt...
            </div>
          ) : data.status === 'error' ? (
            <div className="status-banner err">
              <span>{data.error}</span>
              <button className="btn sm" onClick={() => window.promptforge.openMainWindow('providers')}>
                Configure Provider
              </button>
            </div>
          ) : (
            <DiffView original={data.original} enhanced={data.enhanced} showDiff={showDiff} />
          )}
        </div>

        <div className="floating-foot">
          <span style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>
            <kbd>Enter</kbd> Replace in app · <kbd>Esc</kbd> Dismiss
          </span>
          <div style={{ display: 'flex', gap: 7 }}>
            <button
              className="btn sm"
              disabled={data.status !== 'done' || !data.enhanced}
              onClick={async () => {
                await window.promptforge.copyText(data.enhanced)
                setCopied(true)
                setTimeout(() => setCopied(false), 1200)
              }}
            >
              {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              className="btn sm primary"
              disabled={data.status !== 'done' || !data.enhanced}
              onClick={() => window.promptforge.replaceInTarget(data.enhanced, data.targetHwnd)}
            >
              <CornerDownLeft size={13} /> Replace in App
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
