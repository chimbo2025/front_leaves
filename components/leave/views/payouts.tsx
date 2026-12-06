'use client'

import * as React from 'react'
import { toast } from 'sonner'
import { BadgeCheck, Eye, Hourglass, Printer, Wallet } from 'lucide-react'
import { useLeave } from '@/components/leave/leave-context'
import { PaymentCasesPanel } from '@/components/leave/payment-cases'
import { LetterView, printLetter } from '@/components/leave/views/letter-view'
import { Btn, EmptyState, Modal, Pagination, Panel, SectionHeading, StatCard, TableToolbar, TextInput, usePaged } from '@/components/leave/shared'
import { leaveApi, ApiError, type PayoutRow } from '@/lib/leave-api'
import { fmtShort, formatDateTime, type ApprovalStep, type LeaveRequest } from '@/lib/leave'

/** The letter preview needs a request object; the register row carries it all. */
function toLetterRequest(row: PayoutRow): LeaveRequest {
  return {
    id: String(row.id),
    ref: row.ref,
    referenceNumber: row.reference_number ?? undefined,
    employeeId: row.employee_id ?? '',
    employeeOrg: {
      name: row.employee_name ?? undefined,
      title: row.employee_title ?? undefined,
      department: row.department ?? undefined,
      zone: row.zone ?? undefined,
    },
    leaveTypeId: row.leave_type_id,
    policyId: '',
    startDate: row.start_date ?? '',
    endDate: row.end_date ?? '',
    days: row.days ?? 0,
    approvedDays: row.approved_days ?? undefined,
    letterBody: row.letter_body ?? undefined,
    letterIssuedAt: row.letter_issued_at ?? undefined,
    decidedAt: row.decided_at ?? undefined,
    isPaid: row.is_paid,
    reason: row.reason ?? '',
    status: 'approved',
    createdAt: row.decided_at ?? row.start_date ?? '',
    documents: [],
    steps: row.assignments.map((a, i) => ({
      order: i + 1,
      role: a.role as ApprovalStep['role'],
      roleLabel: a.role,
      assigneeId: a.assignee_id ?? '',
      assigneeName: a.assignee_name ?? '',
      via: 'standing',
      slaDays: 0,
      dueAt: '',
      status: a.status === 'done' ? 'approved' : 'skipped',
    })),
  }
}

/**
 * Register of approved paid leave. Finance records each payment here; the
 * requester, HR, the Directors, the DPP and the approvers see the record.
 */
export function PayoutsView() {
  const { employeeId } = useLeave()
  const [rows, setRows] = React.useState<PayoutRow[]>([])
  const [canMark, setCanMark] = React.useState(false)
  const [loading, setLoading] = React.useState(true)
  const [search, setSearch] = React.useState('')
  const [status, setStatus] = React.useState('all')
  const [letter, setLetter] = React.useState<PayoutRow | null>(null)
  const [marking, setMarking] = React.useState<PayoutRow | null>(null)
  const [note, setNote] = React.useState('')
  const [saving, setSaving] = React.useState(false)
  const letterRef = React.useRef<HTMLDivElement>(null)

  const load = React.useCallback(async () => {
    try {
      const res = await leaveApi.payouts.list()
      setRows(res.data)
      setCanMark(res.can_mark)
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Hitilafu isiyotarajiwa.')
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    void load()
  }, [load])

  const confirmPaid = async () => {
    if (!marking || saving) return
    setSaving(true)
    try {
      await leaveApi.payouts.markPaid(marking.id, note.trim() || null)
      toast.success(`${marking.ref} imewekwa alama ya malipo.`)
      setMarking(null)
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Hitilafu isiyotarajiwa.')
    } finally {
      setSaving(false)
      await load()
    }
  }

  const filtered = rows.filter((r) => {
    if (status === 'paid' && !r.paid_marked_at) return false
    if (status === 'unpaid' && r.paid_marked_at) return false
    const q = search.trim().toLowerCase()
    return !q || r.ref.toLowerCase().includes(q) || (r.employee_name ?? '').toLowerCase().includes(q)
  })
  const paged = usePaged(filtered, 8)
  const paidCount = rows.filter((r) => r.paid_marked_at).length

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <SectionHeading
        title="Leave payments / Malipo ya likizo"
        subtitle="Approved paid leave, and when each payment was recorded and by whom."
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard icon={Wallet} label="Approved paid leave" value={rows.length} hint="Visible to you" tone="teal" />
        <StatCard icon={Hourglass} label="Awaiting payment" value={rows.length - paidCount} hint="Not yet recorded" tone="amber" />
        <StatCard icon={BadgeCheck} label="Paid" value={paidCount} hint="Recorded by Finance" tone="emerald" />
      </div>

      <Panel title={`Payments (${paged.total})`}>
        <TableToolbar
          search={search}
          onSearch={setSearch}
          placeholder="Search reference or employee…"
          count={paged.total}
          filters={[{
            label: 'Payment',
            value: status,
            onChange: setStatus,
            options: [{ value: 'all', label: 'All' }, { value: 'unpaid', label: 'Awaiting payment' }, { value: 'paid', label: 'Paid' }],
          }]}
        />
        {paged.items.length === 0 ? (
          <EmptyState title={loading ? 'Loading…' : 'No paid leave to show'} hint="Approved leave marked as paid appears here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[900px]">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-3 px-5 font-semibold">Employee</th>
                  <th className="py-3 px-3 font-semibold">Reference</th>
                  <th className="py-3 px-3 font-semibold">Leave</th>
                  <th className="py-3 px-3 font-semibold">Period</th>
                  <th className="py-3 px-3 font-semibold">Days</th>
                  <th className="py-3 px-3 font-semibold">Payment</th>
                  <th className="py-3 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paged.items.map((r) => (
                  <tr key={r.id} className="text-[13px] align-middle">
                    <td className="py-3 px-5">
                      <p className="font-medium text-foreground">{r.employee_name ?? '—'}</p>
                      <p className="text-[10px] text-muted-foreground">{[r.employee_title, r.department].filter(Boolean).join(' · ')}</p>
                    </td>
                    <td className="py-3 px-3 font-mono text-muted-foreground whitespace-nowrap">{r.reference_number || r.ref}</td>
                    <td className="py-3 px-3">{r.leave_type}</td>
                    <td className="py-3 px-3 text-muted-foreground whitespace-nowrap">{r.start_date ? fmtShort(r.start_date) : '—'} → {r.end_date ? fmtShort(r.end_date) : '—'}</td>
                    <td className="py-3 px-3 tabular-nums">{r.approved_days ?? r.days}</td>
                    <td className="py-3 px-3">
                      {r.paid_marked_at ? (
                        <div>
                          <p className="text-[12px] font-semibold text-emerald-700 dark:text-emerald-400">Imelipwa / Paid</p>
                          <p className="text-[10px] text-muted-foreground">{formatDateTime(r.paid_marked_at)} · {r.paid_marked_by_name}</p>
                          {r.payment_note && <p className="text-[10px] text-muted-foreground">{r.payment_note}</p>}
                        </div>
                      ) : (
                        <span className="text-[12px] font-semibold text-amber-700 dark:text-amber-300">Inasubiri / Awaiting</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex gap-1.5">
                        <Btn variant="outline" onClick={() => setLetter(r)}><Eye className="w-3.5 h-3.5" /> Letter</Btn>
                        {canMark && !r.paid_marked_at && r.employee_id !== employeeId && (
                          <Btn variant="emerald" onClick={() => { setNote(''); setMarking(r) }}><BadgeCheck className="w-3.5 h-3.5" /> Mark as paid</Btn>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={paged.page} pageSize={paged.size} total={paged.total} onPage={paged.setPage} onPageSize={paged.setSize} />
      </Panel>

      <Modal
        open={marking !== null}
        onClose={() => setMarking(null)}
        title="Thibitisha malipo / Confirm payment"
        subtitle={marking ? `${marking.ref} · ${marking.employee_name}` : undefined}
        size="md"
        footer={
          <Btn variant="emerald" onClick={() => void confirmPaid()} disabled={saving}>
            <BadgeCheck className="w-3.5 h-3.5" /> {saving ? 'Saving…' : 'Confirm paid'}
          </Btn>
        }
      >
        <div className="space-y-3">
          <p className="text-[12px] text-muted-foreground">
            The date, time and your name are recorded and shown to the employee and the approvers. This cannot be undone.
          </p>
          <TextInput label="Note (optional)" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="e.g. payment voucher number" />
        </div>
      </Modal>

      <Modal
        open={letter !== null}
        onClose={() => setLetter(null)}
        title="Barua ya Majibu"
        size="xl"
        footer={
          <Btn onClick={() => { const page = letterRef.current?.querySelector<HTMLElement>('.letter-page'); if (page) printLetter(page) }}>
            <Printer className="h-3.5 w-3.5" /> Chapisha / Print
          </Btn>
        }
      >
        <div ref={letterRef} className="overflow-x-auto pb-1">
          {letter && <LetterView request={toLetterRequest(letter)} />}
        </div>
      </Modal>

      <PaymentCasesPanel />
    </div>
  )
}
