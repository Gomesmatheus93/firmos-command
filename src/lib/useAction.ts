import { useCallback, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { friendlyError } from './errors'
import { toast } from '../ui/toast'

/**
 * Executa uma ação (escrita) protegida contra toque duplo:
 * enquanto a ação roda, novas chamadas são ignoradas. Em caso de erro, mostra
 * a mensagem; no sucesso, atualiza todas as telas.
 */
export function useAction() {
  const qc = useQueryClient()
  const running = useRef(false)
  const [pending, setPending] = useState(false)

  const run = useCallback(
    async <T,>(fn: () => Promise<T>, opts: { success?: string } = {}): Promise<{ ok: boolean; data?: T }> => {
      if (running.current) return { ok: false }
      running.current = true
      setPending(true)
      try {
        const r = await fn()
        if (opts.success) toast(opts.success, 'ok')
        await qc.invalidateQueries()
        return { ok: true, data: r }
      } catch (err) {
        toast(friendlyError(err), 'error')
        // Mesmo com erro, atualiza: outro aparelho pode ter mudado algo
        qc.invalidateQueries()
        return { ok: false }
      } finally {
        running.current = false
        setPending(false)
      }
    },
    [qc],
  )

  return { run, pending }
}

export const newRequestId = () => crypto.randomUUID()
