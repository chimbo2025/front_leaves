'use client'

import * as React from 'react'
import { TextInput } from '@/components/leave/shared'
import { leaveApi, type ApprovalInsight } from '@/lib/leave-api'
import { fmt, fmtShort, hrHasAssessed, isHrStep, statusLabel, type LeaveRequest, type Status } from '@/lib/leave'

export interface ApprovalStage {
  /** The step being decided belongs to HR. */
  isHr: boolean
  /** HR already set the period and payment; later steps only read them. */
  assessed: boolean
  isFinal: boolean
  /** This approver sets the return date, days and paid status. */
  decides: boolean
  /** This approver prepares the response letter (Kumb. Na and body). */
  writesLetter: boolean
}

/**
 * The first HR step decides the period and payment; the second HR step prepares
 * the response letter. Without those, the final approver does what is missing.
 */
export function approvalStage(request: LeaveRequest, isFinal: boolean): ApprovalStage {
  const current = request.steps.find((s) => s.status === 'pending')
  const isHr = Boolean(current && isHrStep(current))
  const assessed = hrHasAssessed(request)
  return {
    isHr,
    assessed,
    isFinal,
    decides: !assessed && (isHr || isFinal),
    writesLetter: (isHr && assessed) || (isFinal && !request.letterBody),
  }
}

/** The requester's earlier leave and annual balance, for the HR assessment. */
function LeaveRecords({ requestId }: { requestId: string }) {
  const [insight, setInsight] = React.useState<ApprovalInsight | null>(null)
  const [state, setState] = React.useState<'loading' | 'ready' | 'failed'>('loading')

  React.useEffect(() => {
    let cancelled = false
    setState('loading')
    leaveApi.requests
      .approvalInsight(requestId)
      .then((res) => { if (!cancelled) { setInsight(res.data); setState('ready') } })
      .catch(() => { if (!cancelled) setState('failed') })
    return () => { cancelled = true }
  }, [requestId])

  if (state === 'loading') return <p className="text-[12px] text-muted-foreground">Inapakia kumbukumbu za likizo… / Loading leave records…</p>
  if (state === 'failed' || !insight) return <p className="text-[12px] text-rose-600 dark:text-rose-400">Kumbukumbu za likizo hazikupatikana. / Leave records could not be loaded.</p>

  const balance = insight.annual_balance
  const breakdown = insight.balance_breakdown
  const history = insight.history ?? []

  return (
    <div className="rounded-xl border border-border p-3 space-y-3">
      <p className="text-[12px] font-semibold text-foreground">Kumbukumbu za likizo za mtumishi / Employee leave records</p>

      {balance && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {([
            ['Zilizopatikana / Accrued', balance.accrued],
            ['Zilizobebwa / Carried over', balance.carryOver],
            ['Zilizotumika / Used', balance.used],
            ['Salio / Remaining', balance.remaining],
          ] as const).map(([label, value]) => (
            <div key={label} className="rounded-lg border border-border bg-warm dark:bg-muted/30 px-2.5 py-2">
              <p className="text-[10px] text-muted-foreground">{label}</p>
              <p className="text-[15px] font-semibold tabular-nums">{value}</p>
            </div>
          ))}
        </div>
      )}

      {breakdown && breakdown.used_by_type.length > 0 && (
        <p className="text-[11px] text-muted-foreground">
          Mwaka wa utumishi {fmt(breakdown.service_year_start)} – {fmt(breakdown.service_year_end)}:{' '}
          {breakdown.used_by_type.map((u) => `${u.name ?? u.code} ${u.days}`).join(' · ')}
        </p>
      )}
      {insight.annual_request_number != null && (
        <p className="text-[11px] text-muted-foreground">
          Ombi la {insight.annual_request_number} la likizo ya mwaka
          {insight.payment_eligible ? ' · anastahili malipo / eligible for payment' : ''}
        </p>
      )}

      {history.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">Hakuna likizo za awali. / No previous leave.</p>
      ) : (
        <div className="max-h-56 overflow-auto">
          <table className="w-full text-left min-w-[620px]">
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="py-1.5 pr-2">Ref</th>
                <th className="py-1.5 pr-2">Aina / Type</th>
                <th className="py-1.5 pr-2">Kipindi / Period</th>
                <th className="py-1.5 pr-2">Siku</th>
                <th className="py-1.5 pr-2">Hali</th>
                <th className="py-1.5">Malipo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {history.map((h) => (
                <tr key={h.id} className="text-[11.5px] align-top">
                  <td className="py-1.5 pr-2 font-mono">{h.ref}</td>
                  <td className="py-1.5 pr-2">
                    {h.leave_type}
                    {h.reason && <span className="block text-[10px] text-muted-foreground">{h.reason}</span>}
                  </td>
                  <td className="py-1.5 pr-2 whitespace-nowrap">{h.start_date ? fmtShort(h.start_date) : '—'} → {h.end_date ? fmtShort(h.end_date) : '—'}</td>
                  <td className="py-1.5 pr-2 tabular-nums">{h.days ?? '—'}</td>
                  <td className="py-1.5 pr-2">{statusLabel(h.status as Status)}</td>
                  <td className="py-1.5">{h.is_paid === true ? (h.paid_marked_at ? 'Imelipwa' : 'Inalipwa') : h.is_paid === false ? 'Bila malipo' : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function ApprovalDecisionPanel({
  request,
  stage,
  returnDate,
  onReturnDate,
  proposedDays,
  days,
  onDays,
  isPaid,
  onPaid,
}: {
  request: LeaveRequest
  stage: ApprovalStage
  returnDate: string
  onReturnDate: (value: string) => void
  /** Days implied by the return date; used when no override is typed. */
  proposedDays: number
  days: string
  onDays: (value: string) => void
  isPaid: boolean
  onPaid: (value: boolean) => void
}) {
  return (
    <>
      {stage.isHr && !stage.assessed && <LeaveRecords requestId={request.id} />}

      {stage.assessed && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[12px] dark:border-emerald-900 dark:bg-emerald-950/40">
          <p className="font-semibold text-foreground">Uamuzi wa HR / Set by HR</p>
          <p className="mt-1 text-foreground">
            Tarehe ya kurudi: <strong>{request.endDate ? fmt(request.endDate) : '—'}</strong> · Siku:{' '}
            <strong>{request.approvedDays ?? request.days}</strong> ·{' '}
            <strong>{request.isPaid ? 'Inalipwa / Paid' : 'Bila malipo / Unpaid'}</strong>
          </p>
        </div>
      )}

      {stage.decides && (
        <>
          <TextInput
            type="date"
            label="Tarehe ya kurudi kazini"
            hint="Siku ambayo mfanyakazi anarudi kazini — siku za likizo huhesabiwa hadi siku inayotangulia."
            value={returnDate}
            min={request.startDate}
            onChange={(e) => { onReturnDate(e.target.value); onDays('') }}
          />
          <TextInput
            type="number"
            min={1}
            max={730}
            label="Idadi ya siku zilizoidhinishwa / Days granted"
            value={days === '' ? (proposedDays > 0 ? String(proposedDays) : '') : days}
            onChange={(e) => onDays(e.target.value)}
          />
          <label className="flex items-center gap-2 text-[12px] font-semibold text-foreground">
            <input type="checkbox" checked={isPaid} onChange={(e) => onPaid(e.target.checked)} className="h-4 w-4 rounded border-border" />
            Likizo hii italipwa / This leave is paid
          </label>
        </>
      )}
    </>
  )
}
