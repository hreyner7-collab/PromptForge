import React, { useMemo } from 'react'
import { diffWords } from '../diff'

interface DiffViewProps {
  original: string
  enhanced: string
  showDiff: boolean
}

export const DiffView: React.FC<DiffViewProps> = ({ original, enhanced, showDiff }) => {
  const tokens = useMemo(() => (showDiff ? diffWords(original, enhanced) : []), [original, enhanced, showDiff])

  if (!enhanced) {
    return (
      <div style={{ color: 'var(--text-subtle)', fontSize: 13 }}>
        Your enhanced prompt will appear here.
      </div>
    )
  }

  if (!showDiff) {
    return <>{enhanced}</>
  }

  return (
    <>
      {tokens.map((tok, idx) => {
        if (tok.type === 'same') return <React.Fragment key={idx}>{tok.text}</React.Fragment>
        if (tok.type === 'add') {
          return (
            <span key={idx} className="diff-add">
              {tok.text}
            </span>
          )
        }
        return (
          <span key={idx} className="diff-del">
            {tok.text}
          </span>
        )
      })}
    </>
  )
}
