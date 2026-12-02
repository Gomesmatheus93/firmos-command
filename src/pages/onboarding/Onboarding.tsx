import { useState } from 'react'
import { useSession } from '../../lib/session'
import { supabase } from '../../lib/supabase'
import type { Establishment } from '../../lib/types'
import { applyBrand } from '../../lib/brand'
import { StepBusiness } from './StepBusiness'
import { StepBrand } from './StepBrand'
import { StepMenu } from './StepMenu'
import { StepDone } from './StepDone'
import { IconLogout } from '../../ui/icons'

const STEPS = ['Seu negócio', 'Marca', 'Cardápio', 'Pronto']
const LAST = STEPS.length - 1
const storageKey = (estId: string) => `firmus.onboarding.${estId}`

/** Passo salvo: o maior entre o do banco e o do navegador (1..3). Sem loja, passo 0. */
function savedStep(est: Establishment | null): number {
  if (!est) return 0
  const local = Number(localStorage.getItem(storageKey(est.id)) ?? 0) || 0
  return Math.min(LAST, Math.max(1, est.onboarding_step ?? 1, local))
}

/**
 * Onboarding do dono do estabelecimento.
 * Passo 1 cria a loja (conta nova). Os demais configuram marca e cardápio.
 * Também é exibido para o adm de uma loja ainda não configurada (onboarding_done = false).
 */
export function Onboarding() {
  const s = useSession()
  const est = s.establishment
  const [step, setStep] = useState(() => savedStep(est))

  /** Vai para um passo e salva (navegador na hora, banco em segundo plano). */
  function goTo(n: number, estId = est?.id) {
    const target = Math.max(0, Math.min(LAST, n))
    setStep(target)
    if (!estId || target < 1) return
    localStorage.setItem(storageKey(estId), String(target))
    // Falha aqui não bloqueia o fluxo: o navegador já guardou o passo
    supabase.rpc('set_onboarding_step', { p_step: target }).then(() => undefined, () => undefined)
  }

  async function next() {
    const from = step
    await s.reload()
    // Logo após criar a loja, o id só existe depois do reload
    const { data } = await supabase.from('establishments').select('id').maybeSingle<{ id: string }>()
    goTo(from + 1, data?.id ?? est?.id)
  }

  return (
    <div className="onb">
      <header className="onb-top">
        <div className="row">
          <div className="brand-mark sm">{(est?.name ?? 'F').charAt(0)}</div>
          <div>
            <div className="bold">{est?.name ?? 'Firmus Comand'}</div>
            <div className="muted" style={{ fontSize: '0.75rem' }}>
              Configuração inicial
            </div>
          </div>
        </div>
        <button className="icon-btn" onClick={() => s.signOut()} aria-label="Sair" title="Sair">
          <IconLogout size={18} />
        </button>
      </header>

      <main className="onb-main">
        <ol className="onb-steps" aria-label="Etapas">
          {STEPS.map((label, i) => (
            <li key={label} className={i === step ? 'current' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
              <span className="onb-num">{i < step ? '✓' : i + 1}</span>
              <span className="onb-label">{label}</span>
            </li>
          ))}
        </ol>

        <section className="onb-card">
          {step === 0 && <StepBusiness onDone={next} />}
          {step === 1 && est && (
            <StepBrand
              est={est}
              onDone={async (name, color) => {
                applyBrand(name, color)
                await next()
              }}
              onSkip={() => goTo(2)}
            />
          )}
          {step === 2 && est && <StepMenu est={est} onDone={next} onBack={() => goTo(1)} />}
          {step === 3 && est && <StepDone est={est} onBack={() => goTo(2)} />}
        </section>
      </main>
    </div>
  )
}
