import React, { useEffect, useRef, useState } from 'react'
import { Sparkles, Copy, Check, CornerDownLeft, X, Loader2 } from 'lucide-react'
import type { AppState } from '../types'

interface QuickPanelProps {
  state: AppState
}

export const QuickPanel: React.FC<QuickPanelProps> = ({ state }) => {
  const [profileId, setProfileId] = useState(state.config.activeProfileId)
  const [input, setInput] = useState('')
  const [output, setOutput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [targetApp, setTargetApp] = useState('')
  const [targetHwnd, setTargetHwnd] = useState(0)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const off = window.promptforge.onPanelFocus((info) => {
      if (info.suggestedProfileId) setProfileId(info.suggestedProfileId)
      setTargetApp(info.targetApp || '')
      setTargetHwnd(info.targetHwnd || 0)
      setError('')
      setTimeout(() => inputRef.current?.focus(), 40)
    })
    return off
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        window.promptforge.windowControl('hide')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const runEnhance = async () => {
    if (!input.trim() || loading) return
    setLoading(true)
    setError('')
    try {
      const res = await window.promptforge.enhance({
        text: input,
        profileId,
        targetApp: targetApp || 'Quick Panel',
      })
      setOutput(res.enhanced)
    } catch (err: any) {
      setError(err?.message || String(err))
    } finally {
      setLoading(false)
    }
  }

  const handleCopy = async () => {
    if (!output) return
    await window.promptforge.copyText(output)
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }

  const handlePaste = async () => {
    if (!output) return
    await window.promptforge.replaceInTarget(output, targetHwnd)
  }

  return (
    <div className="floating-shell">
      <div className="floating-card">
        <div className="floating-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div className="brand-mark" style={{ width: 22, height: 22 }}>
              <Sparkles size={13} />
            </div>
            <strong style={{ fontSize: 13 }}>PromptForge Quick Panel</strong>
            {targetApp && <span className="badge">{targetApp.replace(/\.exe$/i, '')}</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {state.config.projects?.length > 0 && (
              <select
                className="field"
                style={{ width: 'auto', maxWidth: 155, padding: '4px 8px', fontSize: 12 }}
                value={state.config.activeProjectId || ''}
                onChange={(e) =>
                  window.promptforge.updateConfig({ activeProjectId: e.target.value || null })
                }
                title="Active project context"
              >
                <option value="">No Project</option>
                {state.config.projects.map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.name}
                  </option>
                ))}
              </select>
            )}
            <select
              className="field"
              style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
              value={profileId}
              onChange={(e) => setProfileId(e.target.value)}
            >
              {state.profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button className="win-btn" onClick={() => window.promptforge.windowControl('hide')} title="Close (Esc)">
              <X size={15} />
            </button>
          </div>
        </div>

        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', minHeight: 0 }}>
          <div style={{ borderRight: '1px solid var(--border)', display: 'flex', flexDirection: 'column' }}>
            <textarea
              ref={inputRef}
              className="editor"
              style={{ flex: 1, border: 'none', borderRadius: 0, background: 'transparent', resize: 'none' }}
              placeholder="Type or paste a rough prompt for Claude Code, Antigravity, or writing... (Ctrl+Enter to enhance)"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault()
                  runEnhance()
                }
              }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div className="output-body" style={{ flex: 1 }}>
              {loading ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-muted)' }}>
                  <Loader2 size={15} className="spin" /> Enhancing prompt...
                </div>
              ) : error ? (
                <div style={{ color: 'var(--danger)', fontSize: 12.5 }}>{error}</div>
              ) : output ? (
                output
              ) : (
                <span style={{ color: 'var(--text-subtle)' }}>Enhanced prompt appears here.</span>
              )}
            </div>
          </div>
        </div>

        <div className="floating-foot">
          <span style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>
            <kbd>Ctrl+Enter</kbd> Enhance · <kbd>Esc</kbd> Hide
          </span>
          <div style={{ display: 'flex', gap: 7 }}>
            <button className="btn sm" onClick={handleCopy} disabled={!output}>
              {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
            </button>
            {targetHwnd !== 0 && (
              <button className="btn sm" onClick={handlePaste} disabled={!output}>
                <CornerDownLeft size={13} /> Paste into App
              </button>
            )}
            <button className="btn sm primary" onClick={runEnhance} disabled={loading || !input.trim()}>
              {loading ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />} Enhance
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
