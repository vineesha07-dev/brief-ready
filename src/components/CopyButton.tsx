import { useEffect, useRef, useState } from 'react'
import { copyText } from '../lib/clipboard'

interface Props {
  label: string
  getText: () => string
  primary?: boolean
  disabled?: boolean
}

export default function CopyButton({ label, getText, primary, disabled }: Props) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle')
  const timer = useRef<number>()
  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function onClick() {
    const ok = await copyText(getText())
    setState(ok ? 'done' : 'failed')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setState('idle'), 2200)
  }

  const base = 'rounded-md px-4 py-2.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50'
  const look = primary
    ? 'bg-brand text-white hover:bg-brand-dark'
    : 'border border-ink-faint/50 bg-paper text-ink hover:bg-brand-tint'

  return (
    <span className="inline-flex flex-col items-start">
      <button type="button" onClick={onClick} disabled={disabled} className={`${base} ${look}`}>
        {state === 'done' ? 'Copied' : label}
      </button>
      <span role="status" className="sr-only">
        {state === 'done' ? `${label}: copied to the clipboard` : state === 'failed' ? 'Copy failed. Select the text and copy it by hand.' : ''}
      </span>
      {state === 'failed' && <span className="mt-1 text-xs text-missing">Copy failed. Select the text and copy it by hand.</span>}
    </span>
  )
}
