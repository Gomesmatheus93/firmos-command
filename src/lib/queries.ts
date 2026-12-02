import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import {
  nums,
  type CashMovement,
  type CashSession,
  type CashSummary,
  type OrderItem,
  type Payment,
  type Person,
  type Product,
  type Profile,
  type SplitRow,
  type Tab,
  type TabBalance,
  type BoardOrder,
  type Totals,
} from './types'

async function q<T>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await p
  if (error) throw error
  return data as T
}

export function useOpenTabs() {
  return useQuery({
    queryKey: ['tabs', 'open'],
    queryFn: async () =>
      (await q<TabBalance[]>(supabase.from('tab_balances').select('*').eq('status', 'open').order('opened_at'))).map(nums),
  })
}

export function useClosedTabs(enabled: boolean) {
  return useQuery({
    queryKey: ['tabs', 'closed'],
    enabled,
    queryFn: async () =>
      (
        await q<TabBalance[]>(
          supabase.from('tab_balances').select('*').eq('status', 'closed').order('closed_at', { ascending: false }).limit(30),
        )
      ).map(nums),
  })
}

export interface TabDetail {
  tab: Tab
  people: Person[]
  items: OrderItem[]
  payments: Payment[]
  split: SplitRow[]
  totals: Totals
}

export function useTab(id: string) {
  return useQuery({
    queryKey: ['tab', id],
    queryFn: async (): Promise<TabDetail | null> => {
      const [tab, people, items, payments, split, totals] = await Promise.all([
        q<Tab | null>(supabase.from('tabs').select('*').eq('id', id).maybeSingle()),
        q<Person[]>(supabase.from('tab_people').select('*').eq('tab_id', id).order('position')),
        q<OrderItem[]>(
          supabase.from('order_items').select('*, order_item_consumers(person_id), orders(number, status)').eq('tab_id', id).order('created_at', { ascending: false }),
        ),
        q<Payment[]>(supabase.from('payments').select('*').eq('tab_id', id).order('created_at', { ascending: false })),
        q<SplitRow[]>(supabase.rpc('tab_split', { p_tab_id: id })),
        q<Totals[]>(supabase.rpc('tab_totals', { p_tab_id: id })),
      ])
      if (!tab) return null
      return {
        tab,
        people,
        items,
        payments,
        split: split.map(nums),
        totals: nums(totals[0] ?? { gross_cents: 0, discount_cents: 0, net_cents: 0, paid_cents: 0, balance_cents: 0 }),
      }
    },
  })
}

export function useProducts(includeArchived = false) {
  return useQuery({
    queryKey: ['products', includeArchived],
    queryFn: async () => {
      let query = supabase.from('products').select('*').order('category').order('name')
      if (!includeArchived) query = query.eq('archived', false)
      return q<Product[]>(query)
    },
  })
}

export function useOpenCash() {
  return useQuery({
    queryKey: ['cash', 'open'],
    queryFn: async () => {
      const session = await q<CashSession | null>(supabase.from('cash_sessions').select('*').eq('status', 'open').maybeSingle())
      if (!session) return { session: null, summary: null, movements: [] as CashMovement[] }
      const [summary, movements] = await Promise.all([
        q<CashSummary[]>(supabase.rpc('cash_session_summary', { p_session_id: session.id })),
        q<CashMovement[]>(supabase.from('cash_movements').select('*').eq('session_id', session.id).order('created_at', { ascending: false })),
      ])
      return { session, summary: summary[0] ? nums(summary[0]) : null, movements }
    },
  })
}

export function useCashHistory() {
  return useQuery({
    queryKey: ['cash', 'history'],
    queryFn: () =>
      q<CashSession[]>(supabase.from('cash_sessions').select('*').eq('status', 'closed').order('closed_at', { ascending: false }).limit(10)),
  })
}

export function useTeam() {
  return useQuery({
    queryKey: ['team'],
    queryFn: () => q<Profile[]>(supabase.from('profiles').select('*').order('active', { ascending: false }).order('name')),
  })
}

/** Mapa user_id → nome, para mostrar quem fez cada ação. */
export function usePeopleNames() {
  const team = useTeam()
  const map = new Map<string, string>()
  for (const p of team.data ?? []) map.set(p.user_id, p.name)
  return map
}

/** Quadro da cozinha: pedidos não entregues, mais antigos primeiro. */
export function useOrderBoard() {
  return useQuery({
    queryKey: ['orders', 'board'],
    refetchInterval: 5000,
    queryFn: () =>
      q<BoardOrder[]>(
        supabase
          .from('orders')
          .select(
            'id, number, status, created_at, status_changed_at, tab_id, tabs(label, tab_people(id, name)), order_items(id, product_name, quantity, status, whole_table, order_item_consumers(person_id))',
          )
          .neq('status', 'delivered')
          .order('created_at'),
      ),
  })
}
