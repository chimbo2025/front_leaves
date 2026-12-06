'use client'

import { SelectInput } from '@/components/leave/shared'
import type { LeaveReasonDto } from '@/lib/leave-api'

/**
 * Request-form field: the statutory reason, shown only for leave types that
 * have reasons configured. Anything else (such as leave taken abroad) is
 * written by the employee in the comments.
 */
export function LeaveReasonFields({
  reasons,
  reasonId,
  onChange,
}: {
  reasons: LeaveReasonDto[]
  reasonId: string
  onChange: (patch: { leaveReasonId?: string }) => void
}) {
  const selected = reasons.find((r) => String(r.id) === reasonId)

  return (
    <>
      {reasons.length > 0 && (
        <div className="space-y-1">
          <SelectInput
            label="Sababu ya likizo / Leave reason (required)"
            value={selected ? reasonId : ''}
            onChange={(e) => onChange({ leaveReasonId: e.target.value })}
          >
            <option value="">— Chagua sababu / Select a reason —</option>
            {reasons.map((r) => (
              <option key={r.id} value={String(r.id)}>{r.name}</option>
            ))}
          </SelectInput>
          {selected?.description && (
            <p className="text-[11px] text-muted-foreground">Muda / Masharti: {selected.description}</p>
          )}
        </div>
      )}

    </>
  )
}
