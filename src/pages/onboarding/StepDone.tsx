import { useState } from 'react'
import { useSession } from '../../lib/session'
import { rpc } from '../../lib/supabase'
import { useAction } from '../../lib/useAction'
import { useProducts } from '../../lib/queries'
import type { Establishment } from '../../lib/types'
import { Button } from '../../ui/components'

export function StepDone({ est, onBack }: { est: Establishment; onBack: () => void }) {
  const { reload } = useSession()
  const { run, pending } = useAction()
  const products = useProducts()
  const [copied, setCopied] = useState(false)
  const link = `${location.origin}/?loja=${est.slug}`
  const count = products.data?.length ?? 0

  async function finish() {
    const r = await run(() => rpc('finish_onboarding'), { success: 'Tudo pronto. Bom trabalho!' })
    if (r.ok) {
      localStorage.removeItem(`firmus.onboarding.${est.id}`)
      await reload()
    }
  }

  return (
    <div className="stack">
      <div>
        <h1>Tudo pronto!</h1>
        <p className="muted">{est.name} já pode começar a usar o Firmus Comand.</p>
      </div>

      <div className="card stack-sm">
        <span className="field-label">Link de acesso da sua equipe</span>
        <div className="row wrap">
          <code className="grow" style={{ wordBreak: 'break-all' }}>
            {link}
          </code>
          <Button
            variant="secondary"
            className="btn-sm"
            onClick={async () => {
              await navigator.clipboard?.writeText(link)
              setCopied(true)
            }}
          >
            {copied ? 'Copiado ✓' : 'Copiar'}
          </Button>
        </div>
        <span className="muted small">A tela de login abre com o seu logo e a sua cor.</span>
      </div>

      <ol className="checklist">
        <li className={count > 0 ? 'done' : ''}>
          <b>Cardápio</b> — {count > 0 ? `${count} produtos cadastrados.` : 'cadastre em Cardápio.'} Revise preços e marque o que controla estoque.
        </li>
        <li>
          <b>Estoque</b> — lance a quantidade inicial em Estoque (carnes, bebidas…).
        </li>
        <li>
          <b>Equipe</b> — crie o acesso de cada funcionário em Equipe. Libere o caixa para quem for operar.
        </li>
        <li>
          <b>Caixa</b> — antes de atender, abra o caixa com o troco inicial.
        </li>
      </ol>

      <div className="onb-actions">
        <Button variant="ghost" onClick={onBack}>
          Voltar
        </Button>
        <Button onClick={finish} loading={pending}>
          Começar a usar
        </Button>
      </div>
    </div>
  )
}
