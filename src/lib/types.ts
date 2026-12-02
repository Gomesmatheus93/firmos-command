export type Role = 'admin' | 'staff'
export type PayMethod = 'pix' | 'cash' | 'card'

export interface Establishment {
  id: string
  slug: string
  name: string
  primary_color: string
  logo_path: string | null
  timezone: string
  day_start_hour: number
  business_type: string | null
  onboarding_done: boolean
  /** Ausente se a migração do passo ainda não foi aplicada. */
  onboarding_step?: number
  /** Quantidade de comandas numeradas (padrão 50). */
  tab_count?: number
}

export interface Profile {
  user_id: string
  establishment_id: string
  name: string
  email: string | null
  role: Role
  can_manage_cash: boolean
  active: boolean
  provisional?: boolean
  login_code?: string | null
  expires_at?: string | null
}

export interface Product {
  id: string
  name: string
  category: string
  price_cents: number
  available: boolean
  archived: boolean
  track_stock: boolean
  stock_qty: number
  stock_min: number
}

export interface TabBalance {
  tab_id: string
  label: string
  status: 'open' | 'closed'
  opened_at: string
  closed_at: string | null
  gross_cents: number
  discount_cents: number
  paid_cents: number
  balance_cents: number
  item_count: number
  people_count: number
}

export interface Tab {
  id: string
  label: string
  status: 'open' | 'closed'
  discount_cents: number
  opened_at: string
  closed_at: string | null
}

export interface Person {
  id: string
  name: string
  position: number
  removed: boolean
}

export interface OrderItem {
  id: string
  product_id: string | null
  product_name: string
  unit_price_cents: number
  quantity: number
  total_cents: number
  whole_table: boolean
  status: 'active' | 'canceled'
  cancel_reason: string | null
  canceled_by: string | null
  canceled_at: string | null
  created_by: string | null
  created_at: string
  order_item_consumers: { person_id: string }[]
  order_id?: string | null
  orders?: { number: number; status: OrderStatus } | null
}

export type OrderStatus = 'waiting' | 'preparing' | 'ready' | 'delivered'

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  waiting: 'Esperando',
  preparing: 'Preparando',
  ready: 'Pronto',
  delivered: 'Entregue',
}

export interface BoardOrder {
  id: string
  number: number
  status: OrderStatus
  created_at: string
  status_changed_at: string | null
  tab_id: string
  tabs: { label: string; tab_people: { id: string; name: string }[] } | null
  order_items: {
    id: string
    product_name: string
    quantity: number
    status: 'active' | 'canceled'
    whole_table: boolean
    order_item_consumers: { person_id: string }[]
  }[]
}

export interface Payment {
  id: string
  person_id: string | null
  cash_session_id: string
  method: PayMethod
  amount_cents: number
  received_cents: number | null
  change_cents: number
  status: 'active' | 'reversed'
  reverse_reason: string | null
  created_by: string | null
  created_at: string
}

export interface SplitRow {
  person_id: string | null
  person_name: string
  person_position: number
  gross_cents: number
  discount_cents: number
  net_cents: number
  paid_cents: number
  balance_cents: number
}

export interface Totals {
  gross_cents: number
  discount_cents: number
  net_cents: number
  paid_cents: number
  balance_cents: number
}

export interface CashSession {
  id: string
  status: 'open' | 'closed'
  opening_cents: number
  opened_by: string | null
  opened_at: string
  closed_by: string | null
  closed_at: string | null
  expected_cents: number | null
  counted_cents: number | null
  difference_cents: number | null
  note: string | null
}

export interface CashSummary {
  expected_cents: number
  opening_cents: number
  cash_cents: number
  pix_cents: number
  card_cents: number
  supply_cents: number
  withdrawal_cents: number
  payments_count: number
}

export interface CashMovement {
  id: string
  kind: 'withdrawal' | 'supply'
  amount_cents: number
  reason: string | null
  created_by: string | null
  created_at: string
}

export interface StockMovement {
  id: string
  product_id: string
  delta: number
  kind: 'sale' | 'cancel' | 'in' | 'out'
  reason: string | null
  created_by: string | null
  created_at: string
}

export const METHOD_LABEL: Record<PayMethod, string> = { pix: 'Pix', cash: 'Dinheiro', card: 'Cartão' }

/** Converte campos bigint (vêm como string do PostgREST) em number. */
export function nums<T extends object>(row: T): T {
  const out = { ...row } as Record<string, unknown>
  for (const [k, v] of Object.entries(out)) {
    if (k.endsWith('_cents') && typeof v === 'string') out[k] = Number(v)
  }
  return out as T
}
