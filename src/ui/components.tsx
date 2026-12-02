import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { IconBack, IconClose } from './icons'
import { useNavigate } from 'react-router-dom'
import { brl, centsToInput, digitsToCents } from '../lib/money'

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  block?: boolean
  loading?: boolean
}

export function Button({ variant = 'primary', block, loading, className = '', disabled, children, ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`btn btn-${variant} ${block ? 'btn-block' : ''} ${className}`}
    >
      {loading ? <span className="spinner" aria-hidden /> : null}
      <span>{children}</span>
    </button>
  )
}

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const pressedOutside = useRef(false)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  // Fecha ao clicar fora: testa a posição do ponteiro (não o target), exigindo
  // pressionar e soltar fora, para um arrasto de seleção não fechar a janela.
  const outside = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }

  return (
    <dialog
      ref={ref}
      className={`sheet ${wide ? 'sheet-wide' : ''}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onPointerDown={(e) => {
        pressedOutside.current = outside(e)
      }}
      onPointerUp={(e) => {
        if (pressedOutside.current && outside(e)) onClose()
        pressedOutside.current = false
      }}
    >
      {open && (
        <div className="sheet-inner">
          <header className="sheet-head">
            <h1 id={titleId}>{title}</h1>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
              <IconClose />
            </button>
          </header>
          <div className="sheet-body">{children}</div>
          {footer && <footer className="sheet-foot">{footer}</footer>}
        </div>
      )}
    </dialog>
  )
}

/** Campo de dinheiro: digita só números, preenche da direita (como maquininha). */
export function MoneyInput({
  value,
  onChange,
  label,
  autoFocus,
  id,
}: {
  value: number
  onChange: (cents: number) => void
  label?: string
  autoFocus?: boolean
  id?: string
}) {
  return (
    <label className="field">
      {label && <span className="field-label">{label}</span>}
      <div className="money-input">
        <span>R$</span>
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          autoFocus={autoFocus}
          value={centsToInput(value)}
          onChange={(e) => onChange(digitsToCents(e.target.value))}
          onFocus={(e) => e.target.select()}
        />
      </div>
    </label>
  )
}

export function Stepper({ value, onChange, min = 1, max = 99 }: { value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return (
    <div className="stepper">
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="Diminuir">
        −
      </button>
      <span aria-live="polite">{value}</span>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="Aumentar">
        +
      </button>
    </div>
  )
}

export function PageHeader({ title, back, right, sub }: { title: ReactNode; back?: string | true; right?: ReactNode; sub?: ReactNode }) {
  const nav = useNavigate()
  return (
    <header className="page-head">
      {back && (
        <button className={`icon-btn back-btn ${back === '/mais' ? 'mobile-only' : ''}`} aria-label="Voltar" onClick={() => (back === true ? nav(-1) : nav(back))}>
          <IconBack />
        </button>
      )}
      <div className="page-title">
        <h1>{title}</h1>
        {sub && <div className="page-sub">{sub}</div>}
      </div>
      {right}
    </header>
  )
}

export function Money({ cents, className = '' }: { cents: number; className?: string }) {
  return <span className={`money ${cents < 0 ? 'neg' : ''} ${className}`}>{brl(cents)}</span>
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

export function Loading() {
  return (
    <div className="loading">
      <span className="spinner" /> Carregando…
    </div>
  )
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = (error as { message?: string })?.message ?? 'Erro ao carregar.'
  return (
    <div className="error-box">
      <p>{/fetch/i.test(msg) ? 'Sem conexão com o servidor.' : msg}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Tentar de novo
        </Button>
      )}
    </div>
  )
}

export function Chip({ active, onClick, children, disabled }: { active?: boolean; onClick?: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" className={`chip ${active ? 'chip-on' : ''}`} onClick={onClick} disabled={disabled} aria-pressed={active}>
      {children}
    </button>
  )
}

export function fmtTime(iso: string | null | undefined) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

export function fmtDateTime(iso: string | null | undefined) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}
