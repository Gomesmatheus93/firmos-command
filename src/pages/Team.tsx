import { useState } from 'react'
import { useTeam } from '../lib/queries'
import { useAuthed } from '../lib/session'
import { rpc, supabase } from '../lib/supabase'
import { useAction } from '../lib/useAction'
import type { Profile } from '../lib/types'
import { Button, Chip, ErrorBox, Loading, PageHeader, Sheet, fmtDateTime } from '../ui/components'
import { createProvisionalAccess, type ProvisionalAccess } from '../lib/provisional'

/** Chama a Edge Function staff-admin (a chave secreta fica só no servidor). */
async function staffAdmin(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('staff-admin', { body })
  if (error) {
    // Tenta extrair a mensagem em português devolvida pela função
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.json === 'function') {
      const j = await ctx.json().catch(() => null)
      if (j?.error) throw new Error(j.error)
    }
    throw error
  }
  if (data?.error) throw new Error(data.error)
  return data
}

export function TeamPage() {
  const { profile, establishment } = useAuthed()
  const team = useTeam()
  const [provOpen, setProvOpen] = useState(false)
  const { run, pending } = useAction()
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState<Profile | null>(null)

  return (
    <>
      <PageHeader title="Equipe" back="/mais" />
      <div className="page">
        {team.isLoading ? (
          <Loading />
        ) : team.error ? (
          <ErrorBox error={team.error} onRetry={() => team.refetch()} />
        ) : (
          <div className="list">
            {team.data!.map((p) => (
              <button key={p.user_id} className="list-item" onClick={() => setSelected(p)}>
                <span className="grow">
                  <span className={`bold ${p.active ? '' : 'muted strike'}`}>{p.name}</span>
                  {p.user_id === profile.user_id && <span className="muted small"> (você)</span>}
                  <br />
                  <span className="muted small">{p.email}</span>
                </span>
                {p.role === 'admin' ? (
                  <span className="badge badge-brand">Adm</span>
                ) : p.can_manage_cash ? (
                  <span className="badge">Caixa</span>
                ) : null}
                {p.provisional && p.active && <ProvisionalBadge expiresAt={p.expires_at} />}
                {!p.active && <span className="badge badge-danger">{p.provisional ? 'Encerrado' : 'Desativado'}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="fab-bar">
        <Button variant="secondary" onClick={() => setCreating(true)}>
          + Funcionário com e-mail
        </Button>
        <Button onClick={() => setProvOpen(true)}>+ Acesso provisório</Button>
      </div>
      <CreateSheet open={creating} onClose={() => setCreating(false)} />
      <ProvisionalSheet open={provOpen} onClose={() => setProvOpen(false)} slug={establishment.slug} />
      <MemberSheet
        member={selected}
        isSelf={selected?.user_id === profile.user_id}
        onClose={() => setSelected(null)}
        pending={pending}
        onCash={(allowed) =>
          run(() => rpc('set_staff_cash_permission', { p_user_id: selected!.user_id, p_allowed: allowed }), {
            success: allowed ? 'Caixa liberado' : 'Caixa bloqueado',
          }).then((r) => r.ok && setSelected(null))
        }
        onActive={(active) =>
          run(() => staffAdmin({ action: active ? 'reactivate' : 'deactivate', user_id: selected!.user_id }), {
            success: active ? 'Usuário reativado' : 'Usuário desativado',
          }).then((r) => r.ok && setSelected(null))
        }
        onExtend={(days) =>
          run(() => rpc('extend_provisional_staff', { p_user_id: selected!.user_id, p_days: days }), {
            success: `Acesso renovado por ${days} dia${days > 1 ? 's' : ''}`,
          }).then((r) => r.ok && setSelected(null))
        }
        onEnd={() =>
          run(() => rpc('end_provisional_staff', { p_user_id: selected!.user_id }), { success: 'Acesso encerrado' }).then(
            (r) => r.ok && setSelected(null),
          )
        }
        onPassword={(password) =>
          run(() => staffAdmin({ action: 'set_password', user_id: selected!.user_id, password }), { success: 'Senha alterada' }).then(
            (r) => r.ok && setSelected(null),
          )
        }
      />
    </>
  )
}

function CreateSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { run, pending } = useAction()
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'staff', can_manage_cash: false })
  const valid = f.name.trim() && /\S+@\S+\.\S+/.test(f.email) && f.password.length >= 8
  async function submit() {
    const r = await run(() => staffAdmin({ action: 'create', ...f }), { success: 'Funcionário criado' })
    if (r.ok) {
      setF({ name: '', email: '', password: '', role: 'staff', can_manage_cash: false })
      onClose()
    }
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Novo funcionário"
      footer={
        <Button block onClick={submit} loading={pending} disabled={!valid}>
          Criar acesso
        </Button>
      }
    >
      <label className="field">
        <span className="field-label">Nome</span>
        <input value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </label>
      <label className="field">
        <span className="field-label">E-mail (login)</span>
        <input type="email" autoComplete="off" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      </label>
      <label className="field">
        <span className="field-label">Senha inicial (mín. 8 caracteres)</span>
        <input type="text" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
      </label>
      <label className="field">
        <span className="field-label">Perfil</span>
        <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
          <option value="staff">Funcionário</option>
          <option value="admin">Administrador</option>
        </select>
      </label>
      {f.role === 'staff' && (
        <label className="check">
          <input type="checkbox" checked={f.can_manage_cash} onChange={(e) => setF({ ...f, can_manage_cash: e.target.checked })} />
          Pode operar o caixa (abrir, sangria, suprimento, fechar)
        </label>
      )}
    </Sheet>
  )
}

function MemberSheet({
  member,
  isSelf,
  onClose,
  pending,
  onCash,
  onActive,
  onPassword,
  onExtend,
  onEnd,
}: {
  member: Profile | null
  isSelf: boolean
  onClose: () => void
  pending: boolean
  onCash: (allowed: boolean) => void
  onActive: (active: boolean) => void
  onPassword: (password: string) => void
  onExtend: (days: number) => void
  onEnd: () => void
}) {
  const [password, setPassword] = useState('')
  return (
    <Sheet open={!!member} onClose={onClose} title={member?.name ?? ''}>
      {member && (
        <>
          <p className="muted">
            {member.email} · {member.role === 'admin' ? 'Administrador' : 'Funcionário'}
          </p>
          {member.provisional && (
            <div className="card stack-sm">
              <div className="row-between">
                <span className="field-label">Acesso provisório</span>
                <ProvisionalBadge expiresAt={member.expires_at} active={member.active} />
              </div>
              <span>
                Usuário: <code className="bold">{member.login_code}</code>
              </span>
              <span className="muted small">A senha só aparece na hora em que o acesso é gerado. Se esqueceu, encerre e gere outro.</span>
              <div className="row wrap">
                <Button variant="secondary" className="btn-sm" loading={pending} onClick={() => onExtend(1)}>
                  Renovar 1 dia
                </Button>
                <Button variant="secondary" className="btn-sm" loading={pending} onClick={() => onExtend(7)}>
                  Renovar 7 dias
                </Button>
                {member.active && (
                  <Button variant="danger" className="btn-sm" loading={pending} onClick={() => confirm(`Encerrar o acesso de ${member.name}?`) && onEnd()}>
                    Encerrar acesso
                  </Button>
                )}
              </div>
            </div>
          )}
          {member.role === 'staff' && member.active && (
            <Button variant="secondary" block loading={pending} onClick={() => onCash(!member.can_manage_cash)}>
              {member.can_manage_cash ? 'Bloquear acesso ao caixa' : 'Liberar acesso ao caixa'}
            </Button>
          )}
          {!member.provisional && (
          <div className="stack-sm">
            <span className="field-label">Nova senha (mín. 8 caracteres)</span>
            <div className="row">
              <input
                className="grow"
                type="text"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{ minHeight: 48, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line)', fontSize: 16 }}
              />
              <Button variant="secondary" disabled={password.length < 8} loading={pending} onClick={() => onPassword(password)}>
                Alterar
              </Button>
            </div>
          </div>
          )}
          {!isSelf && !member.provisional &&
            (member.active ? (
              <Button variant="danger" block loading={pending} onClick={() => confirm(`Desativar ${member.name}? O acesso é bloqueado na hora.`) && onActive(false)}>
                Desativar
              </Button>
            ) : (
              <Button block loading={pending} onClick={() => onActive(true)}>
                Reativar
              </Button>
            ))}
        </>
      )}
    </Sheet>
  )
}

function ProvisionalBadge({ expiresAt, active = true }: { expiresAt?: string | null; active?: boolean }) {
  if (!active) return <span className="badge badge-danger">Encerrado</span>
  const expired = !!expiresAt && new Date(expiresAt) <= new Date()
  if (expired) return <span className="badge badge-danger">Expirado</span>
  return <span className="badge badge-warn">Provisório{expiresAt ? ` · até ${fmtDateTime(expiresAt)}` : ''}</span>
}

const DAYS = [1, 7, 30]

function ProvisionalSheet({ open, onClose, slug }: { open: boolean; onClose: () => void; slug: string }) {
  const { run, pending } = useAction()
  const [name, setName] = useState('')
  const [days, setDays] = useState(7)
  const [result, setResult] = useState<ProvisionalAccess | null>(null)
  const [copied, setCopied] = useState(false)
  const link = `${location.origin}/?loja=${slug}`

  function close() {
    setResult(null)
    setName('')
    setDays(7)
    setCopied(false)
    onClose()
  }

  async function generate() {
    const r = await run(() => createProvisionalAccess(slug, name.trim(), days), { success: 'Acesso criado' })
    if (r.ok && r.data) setResult(r.data)
  }

  const shareText = result
    ? `Acesso ao sistema (${result.name})\nLink: ${link}\nUsuário: ${result.code}\nSenha: ${result.pin}\nVálido até ${fmtDateTime(result.expiresAt)}`
    : ''

  return (
    <Sheet
      open={open}
      onClose={close}
      title={result ? 'Acesso criado' : 'Acesso provisório'}
      footer={
        result ? (
          <>
            <Button
              block
              onClick={async () => {
                await navigator.clipboard?.writeText(shareText)
                setCopied(true)
              }}
            >
              {copied ? 'Copiado ✓' : 'Copiar dados para enviar'}
            </Button>
            <Button variant="ghost" block onClick={close}>
              Concluir
            </Button>
          </>
        ) : (
          <Button block onClick={generate} loading={pending} disabled={!name.trim()}>
            Gerar usuário e senha
          </Button>
        )
      }
    >
      {result ? (
        <>
          <div className="access-card">
            <div>
              <span className="muted small">Link da equipe</span>
              <code>{link}</code>
            </div>
            <div className="access-row">
              <div>
                <span className="muted small">Usuário</span>
                <strong>{result.code}</strong>
              </div>
              <div>
                <span className="muted small">Senha</span>
                <strong>{result.pin}</strong>
              </div>
            </div>
            <span className="muted small">
              {result.name} · válido até {fmtDateTime(result.expiresAt)}
            </span>
          </div>
          <div className="banner banner-warn">Anote ou envie agora: a senha não aparece de novo.</div>
          <p className="muted small">O funcionário acessa só Comandas, Pedidos e Cardápio. Ao vencer, o acesso para na hora.</p>
        </>
      ) : (
        <>
          <p className="muted small">
            Gera um usuário e uma senha curtos para o funcionário entrar pelo link da equipe. Ele terá acesso só a Comandas, Pedidos e
            Cardápio.
          </p>
          <label className="field">
            <span className="field-label">Nome do funcionário</span>
            <input autoFocus value={name} maxLength={80} placeholder="Ex.: João (garçom)" onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="stack-sm">
            <span className="field-label">Validade</span>
            <div className="chips">
              {DAYS.map((d) => (
                <Chip key={d} active={days === d} onClick={() => setDays(d)}>
                  {d === 1 ? '1 dia' : `${d} dias`}
                </Chip>
              ))}
            </div>
          </div>
        </>
      )}
    </Sheet>
  )
}
