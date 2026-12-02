import { Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom'
import { useAuthed, useSession } from './lib/session'
import { useOpenCash, useOrderBoard } from './lib/queries'
import { configMissing, logoUrl } from './lib/supabase'
import { IconBox, IconChart, IconFlame, IconLogout, IconMenu, IconMore, IconPalette, IconReceipt, IconUsers, IconWallet } from './ui/icons'
import { Button, Loading } from './ui/components'
import { LoginPage } from './pages/Login'
import { TabsPage } from './pages/Tabs'
import { TabPage } from './pages/Tab'
import { MenuPage } from './pages/Menu'
import { CashPage } from './pages/Cash'
import { MorePage } from './pages/More'
import { OrdersPage } from './pages/Orders'
import { SummaryPage } from './pages/Summary'
import { StockPage } from './pages/Stock'
import { TeamPage } from './pages/Team'
import { BrandPage } from './pages/Brand'
import { Onboarding } from './pages/onboarding/Onboarding'

export function App() {
  const s = useSession()

  if (configMissing) {
    return (
      <div className="center-page">
        <h1>Firmus Comand</h1>
        <p>Configuração ausente: defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja o README).</p>
      </div>
    )
  }
  if (s.loading) return <Loading />
  if (!s.session) {
    return (
      <Routes>
        <Route path="*" element={<LoginPage />} />
      </Routes>
    )
  }
  // Conta nova (sem loja) ou loja ainda não configurada pelo adm: onboarding.
  // Mesmo ponto da árvore nos dois casos, para o passo atual não se perder.
  if (s.needsEstablishment || (s.profile && s.establishment && s.isAdmin && !s.establishment.onboarding_done)) {
    return <Onboarding />
  }
  if (!s.profile || !s.establishment) {
    return (
      <div className="center-page">
        <p>{s.error ?? 'Não foi possível carregar seu acesso.'}</p>
        <Button variant="secondary" onClick={() => s.reload()}>
          Tentar de novo
        </Button>
        <Button variant="ghost" onClick={() => s.signOut()}>
          Sair
        </Button>
      </div>
    )
  }

  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<TabsPage />} />
        <Route path="comanda/:id" element={<TabPage />} />
        <Route path="pedidos" element={<OrdersPage />} />
        <Route path="cardapio" element={<MenuPage />} />
        <Route path="caixa" element={<CashOnly><CashPage /></CashOnly>} />
        <Route path="mais" element={<MorePage />} />
        <Route path="resumo" element={<AdminOnly><SummaryPage /></AdminOnly>} />
        <Route path="estoque" element={<AdminOnly><StockPage /></AdminOnly>} />
        <Route path="equipe" element={<AdminOnly><TeamPage /></AdminOnly>} />
        <Route path="marca" element={<AdminOnly><BrandPage /></AdminOnly>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

/** Caixa: só adm ou funcionário com caixa liberado. */
function CashOnly({ children }: { children: React.ReactNode }) {
  const { canCash } = useSession()
  return canCash ? <>{children}</> : <Navigate to="/" replace />
}

function AdminOnly({ children }: { children: React.ReactNode }) {
  const { isAdmin } = useSession()
  return isAdmin ? <>{children}</> : <Navigate to="/" replace />
}

function Shell() {
  const { establishment, profile, isAdmin, canCash, signOut } = useAuthed()
  const cash = useOpenCash()
  const logo = logoUrl(establishment.logo_path)
  const cashOpen = !!cash.data?.session
  const board = useOrderBoard()
  const activeOrders = (board.data ?? []).filter(
    (o) => o.status !== 'ready' && o.order_items.some((i) => i.status === 'active'),
  ).length

  return (
    <div className="app">
      <aside className="sidebar" aria-label="Menu lateral">
        <div className="sidebar-brand">
          {logo ? <img src={logo} alt="" className="brand-logo" /> : <div className="brand-mark">{establishment.name.charAt(0)}</div>}
          <div className="grow">
            <div className="brand-name ellipsis">{establishment.name}</div>
            <div className="brand-sub">Firmus Comand</div>
          </div>
        </div>

        <nav className="side-nav">
          <div className="side-label">Operação</div>
          <NavLink to="/" end>
            <IconReceipt />
            Comandas
          </NavLink>
          <NavLink to="/pedidos">
            <IconFlame />
            Pedidos
            {activeOrders > 0 && <span className="nav-count">{activeOrders}</span>}
          </NavLink>
          <NavLink to="/cardapio">
            <IconMenu />
            Cardápio
          </NavLink>
          {canCash && (
            <NavLink to="/caixa">
              <IconWallet />
              Caixa
              <span className={`dot ${cashOpen ? 'dot-ok' : 'dot-off'}`} title={cashOpen ? 'Caixa aberto' : 'Caixa fechado'} />
            </NavLink>
          )}
          {isAdmin && (
            <>
              <div className="side-label">Gestão</div>
              <NavLink to="/resumo">
                <IconChart />
                Resumo do dia
              </NavLink>
              <NavLink to="/estoque">
                <IconBox />
                Estoque
              </NavLink>
              <NavLink to="/equipe">
                <IconUsers />
                Equipe
              </NavLink>
              <NavLink to="/marca">
                <IconPalette />
                Marca
              </NavLink>
            </>
          )}
        </nav>

        <div className="sidebar-user">
          <div className="avatar">{profile.name.charAt(0).toUpperCase()}</div>
          <div className="grow">
            <div className="bold ellipsis small">{profile.name}</div>
            <div className="muted ellipsis" style={{ fontSize: '0.75rem' }}>
              {isAdmin ? 'Administrador' : 'Funcionário'}
            </div>
          </div>
          <button className="icon-btn" onClick={() => signOut()} aria-label="Sair" title="Sair">
            <IconLogout size={18} />
          </button>
        </div>
      </aside>

      <main className="app-main">
        <Outlet />
      </main>

      <nav className="bottom-nav" aria-label="Navegação principal">
        <NavLink to="/" end>
          <IconReceipt />
          Comandas
        </NavLink>
        <NavLink to="/pedidos" className="nav-with-count">
          <IconFlame />
          Pedidos
          {activeOrders > 0 && <span className="nav-count">{activeOrders}</span>}
        </NavLink>
        <NavLink to="/cardapio">
          <IconMenu />
          Cardápio
        </NavLink>
        {canCash && (
          <NavLink to="/caixa">
            <IconWallet />
            Caixa
          </NavLink>
        )}
        <NavLink to="/mais">
          <IconMore />
          Menu
        </NavLink>
      </nav>
    </div>
  )
}
