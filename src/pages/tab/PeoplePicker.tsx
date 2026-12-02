import type { Person } from '../../lib/types'
import { Chip } from '../../ui/components'

/** Seleção de quem consumiu. Lista vazia = mesa toda. */
export function PeoplePicker({ people, value, onChange }: { people: Person[]; value: string[]; onChange: (ids: string[]) => void }) {
  const active = people.filter((p) => !p.removed)
  if (active.length === 0) return null
  return (
    <div className="stack-sm">
      <span className="field-label">Quem consumiu</span>
      <div className="chips">
        <Chip active={value.length === 0} onClick={() => onChange([])}>
          Mesa toda
        </Chip>
        {active.map((p) => {
          const on = value.includes(p.id)
          return (
            <Chip key={p.id} active={on} onClick={() => onChange(on ? value.filter((x) => x !== p.id) : [...value, p.id])}>
              {p.name}
            </Chip>
          )
        })}
      </div>
      {value.length > 1 && <span className="muted small">Dividido igualmente entre {value.length} pessoas.</span>}
    </div>
  )
}
