'use client'

import { useState } from 'react'
import { Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { Btn, ConfirmModal, EmptyState, Modal, Panel, SelectInput, TextArea, TextInput } from '@/components/leave/shared'
import { useLeaveReasons } from '@/components/leave/use-leave-reasons'
import type { LeaveReasonDto } from '@/lib/leave-api'
import type { LeaveType } from '@/lib/leave'

interface ReasonDraft {
  id: number | null
  name: string
  description: string
  maximumDays: string
  active: boolean
}

const EMPTY: ReasonDraft = { id: null, name: '', description: '', maximumDays: '', active: true }

/**
 * Policy authoring for the statutory reasons of each leave type. A type with at
 * least one active reason makes employees pick one on the request form.
 */
export function LeaveReasonsPanel({ leaveTypes, canEdit }: { leaveTypes: LeaveType[]; canEdit: boolean }) {
  const { reasonsFor, createReason, updateReason, deleteReason } = useLeaveReasons({ all: canEdit })
  const [typeId, setTypeId] = useState('')
  const [draft, setDraft] = useState<ReasonDraft | null>(null)
  const [deleting, setDeleting] = useState<LeaveReasonDto | null>(null)
  const [saving, setSaving] = useState(false)

  // Open on a type that already has reasons, so the list is not empty at first.
  const selectedId =
    typeId || leaveTypes.find((t) => reasonsFor(t.id).length > 0)?.id || leaveTypes[0]?.id || ''
  const rows = reasonsFor(selectedId)
  const typeName = leaveTypes.find((t) => t.id === selectedId)?.name ?? ''

  const save = async () => {
    if (!draft || !draft.name.trim() || saving) return
    const body = {
      name: draft.name.trim(),
      description: draft.description.trim() || null,
      maximum_days: draft.maximumDays === '' ? null : Number(draft.maximumDays),
      active: draft.active,
    }
    setSaving(true)
    const ok = draft.id === null
      ? await createReason({ ...body, leave_type_id: selectedId })
      : await updateReason(draft.id, body)
    setSaving(false)
    if (ok) setDraft(null)
  }

  return (
    <Panel
      title="Leave reasons / Sababu za likizo"
      subtitle="Reasons set by law and regulation for a leave type. Employees must choose one when the type has active reasons."
    >
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div className="min-w-[260px]">
          <SelectInput label="Leave type" value={selectedId} onChange={(e) => setTypeId(e.target.value)}>
            {leaveTypes.map((t) => (
              <option key={t.id} value={t.id}>{t.name} · {t.swahili} ({reasonsFor(t.id).length})</option>
            ))}
          </SelectInput>
        </div>
        {canEdit && selectedId && (
          <Btn onClick={() => setDraft({ ...EMPTY })}>
            <Plus className="w-4 h-4" /> Add reason
          </Btn>
        )}
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No reasons for this leave type" hint="Employees can request it without choosing a reason." />
      ) : (
        <ol className="space-y-2">
          {rows.map((reason, index) => (
            <li key={reason.id} className="flex items-start gap-3 rounded-xl border border-border px-3 py-2.5">
              <span className="text-[11px] font-mono text-muted-foreground pt-0.5">{index + 1}.</span>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold text-foreground">
                  {reason.name}
                  {!reason.active && <span className="ml-2 text-[10px] uppercase tracking-wide text-amber-600 dark:text-amber-400">inactive</span>}
                </p>
                {(reason.description || reason.maximum_days != null) && (
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {reason.description}
                    {reason.maximum_days != null && `${reason.description ? ' · ' : ''}max ${reason.maximum_days} days`}
                  </p>
                )}
              </div>
              {canEdit && (
                <div className="flex shrink-0 gap-1">
                  <Btn
                    variant="ghost"
                    aria-label={`Edit ${reason.name}`}
                    onClick={() => setDraft({
                      id: reason.id,
                      name: reason.name,
                      description: reason.description ?? '',
                      maximumDays: reason.maximum_days == null ? '' : String(reason.maximum_days),
                      active: reason.active,
                    })}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </Btn>
                  <Btn variant="ghost" aria-label={`Delete ${reason.name}`} onClick={() => setDeleting(reason)}>
                    <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                  </Btn>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      <Modal
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={draft?.id === null ? `New reason — ${typeName}` : `Edit reason — ${typeName}`}
        size="md"
        footer={
          <Btn onClick={() => void save()} disabled={!draft?.name.trim() || saving}>
            <Check className="w-3.5 h-3.5" /> Save reason
          </Btn>
        }
      >
        {draft && (
          <div className="space-y-4">
            <TextInput label="Reason / Sababu" value={draft.name} maxLength={255} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            <TextArea label="Duration & conditions / Muda na masharti" rows={2} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="e.g. Siku 3" />
            <TextInput label="Maximum days (optional)" hint="Shown for reference; leave blank when it depends on approval." type="number" min={0} value={draft.maximumDays} onChange={(e) => setDraft({ ...draft, maximumDays: e.target.value })} />
            <label className="flex items-center gap-2 text-[12px] text-foreground">
              <input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} className="accent-teal-700" /> Active (offered on the request form)
            </label>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete this reason?"
        confirmLabel="Delete reason"
        tone="danger"
        message={<p>“{deleting?.name}” will no longer be offered. Requests already filed keep showing its name.</p>}
        onConfirm={() => {
          if (deleting) void deleteReason(deleting.id)
          setDeleting(null)
        }}
      />
    </Panel>
  )
}
