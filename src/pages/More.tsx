import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuthed } from '../lib/session'
import { useOpenCash, useProducts } from '../lib/queries'
import { logoUrl } from '../lib/supabase'
import { PageHeader } from '../ui/components'
import { IconBox, IconChart, IconFlame, IconLogout, IconMenu, IconPalette, IconReceipt, IconUsers, IconWallet } from '../ui/icons'

function Tile({ to, icon, label, hint }: { to: string; icon: ReactNode; label: string; hint?: ReactNode }) {
  return (
    <Link to={to} className="tile">
      <span className="tile-icon">{icon}</span>
      <span className="tile-label">{label}</span>
      {hint && <span className="tile-hint">{hint}</span>}
    </Link>
  )
}

export function MorePage() {
  const { profile, establishment, isAdmin, canCash, signOut } = useAuthed()
  const products = useProducts()
  const cash = useOpenCash()
  const low = (products.data ?? []).filter((p) => p.track_stock && p.stock_qty <= p.stock_min).length
  const logo = logoUrl(establishment.logo_path)

  return (
    <>
      <PageHeader title="Menu" sub={establishment.name} right={logo ? <img src={logo} alt="" className="head-logo" /> : undefined} />
      <div className="page">
        <div className="user-strip">
          <span className="avatar">{profile.name.charAt(0).toUpperCase()}</span>
          <span className="grow">
            <span className="muted small">Usuário</span>
            <br />
            <b>{profile.name}</b>
            <span className="muted small">
              {' '}
              · {isAdmin ? 'Administrador' : profile.provisional ? `Acesso provisório (${profile.login_code})` : 'Funcionário'}
            </span>
          </span>
          <button className="icon-btn" onClick={() => signOut()} aria-label="Sair" title="Sair">
            <IconLogout />
          </button>
        </div>

        <div className="tile-grid">
          <Tile to="/" icon={<IconReceipt size={30} />} label="Comandas" />
          <Tile to="/pedidos" icon={<IconFlame size={30} />} label="Pedidos" />
          <Tile to="/cardapio" icon={<IconMenu size={30} />} label="Cardápio" />
          {canCash && (
            <Tile
              to="/caixa"
              icon={<IconWallet size={30} />}
              label="Caixa"
              hint={<span className={cash.data?.session ? 'ok' : 'off'}>{cash.data?.session ? 'Aberto' : 'Fechado'}</span>}
            />
          )}
          {isAdmin && (
            <>
              <Tile to="/resumo" icon={<IconChart size={30} />} label="Resumo do dia" />
              <Tile to="/estoque" icon={<IconBox size={30} />} label="Estoque" hint={low > 0 ? <span className="off">{low} abaixo do mínimo</span> : undefined} />
              <Tile to="/equipe" icon={<IconUsers size={30} />} label="Equipe" />
              <Tile to="/marca" icon={<IconPalette size={30} />} label="Marca e ajustes" />
            </>
          )}
        </div>

        <p className="muted small center">Firmus Comand · Firmus Tech</p>
      </div>
    </>
  )
}
