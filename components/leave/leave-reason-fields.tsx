'use client'

import { SelectInput, TextInput } from '@/components/leave/shared'
import type { LeaveReasonDto } from '@/lib/leave-api'

/**
 * Request-form fields: the statutory reason (shown only for leave types that
 * have reasons configured) and the destination country for leave spent abroad.
 */
export function LeaveReasonFields({
  reasons,
  reasonId,
  abroad,
  country,
  onChange,
}: {
  reasons: LeaveReasonDto[]
  reasonId: string
  abroad: boolean
  country: string
  onChange: (patch: { leaveReasonId?: string; abroad?: boolean; destinationCountry?: string }) => void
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

      <div className="space-y-3">
        <label className="flex items-center gap-2 text-[12px] text-foreground">
          <input
            type="checkbox"
            checked={abroad}
            onChange={(e) => onChange({ abroad: e.target.checked })}
            className="accent-teal-700"
          />
          <span className="font-semibold">Nitatumia likizo nje ya nchi / Leave will be taken outside the country</span>
        </label>
        {abroad && (
          <TextInput
            label="Nchi / Country (required)"
            value={country}
            maxLength={120}
            onChange={(e) => onChange({ destinationCountry: e.target.value })}
            placeholder="e.g. Kenya"
          />
        )}
      </div>
    </>
  )
}
