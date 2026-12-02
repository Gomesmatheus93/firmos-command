import { useEffect, useState } from 'react'

type Kind = 'ok' | 'error' | 'info'
interface Toast { id: number; text: string; kind: Kind }

let listeners: ((t: Toast[]) => void)[] = []
let items: Toast[] = []
let seq = 0

function emit() {
  for (const l of listeners) l(items)
}

export function toast(text: string, kind: Kind = 'info') {
  const t = { id: ++seq, text, kind }
  items = [...items.filter((x) => x.text !== text), t].slice(-3)
  emit()
  setTimeout(() => {
    items = items.filter((x) => x.id !== t.id)
    emit()
  }, kind === 'error' ? 6000 : 2500)
}

export function Toaster() {
  const [list, setList] = useState<Toast[]>([])
  useEffect(() => {
    listeners.push(setList)
    return () => {
      listeners = listeners.filter((l) => l !== setList)
    }
  }, [])
  return (
    <div className="toaster" role="status" aria-live="polite">
      {list.map((t) => (
        <div
          key={t.id}
          className={`toast toast-${t.kind}`}
          onClick={() => {
            items = items.filter((x) => x.id !== t.id)
            emit()
          }}
        >
          {t.text}
        </div>
      ))}
    </div>
  )
}
