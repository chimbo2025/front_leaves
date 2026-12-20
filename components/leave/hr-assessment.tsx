'use client'

import { ClipboardCheck, MessageSquareText } from 'lucide-react'
import { fmtShort, hrHasAssessed, isHrStep, stepPosition, type LeaveRequest } from '@/lib/leave'
import { useLeave } from '@/components/leave/leave-context'

/**
 * What HR decided for this request: the days granted, whether it is paid, when
 * the leave starts and when the employee returns, and HR's comment. Shown to
 * every approver after HR and to anyone reading the request. Renders nothing
 * until HR has assessed it.
 */
export function HrAssessmentBox({ request }: { request: LeaveRequest }) {
  const { employees } = useLeave()
  if (!hrHasAssessed(request)) return null

  const step = request.steps.find((s) => isHrStep(s) && (s.decision ?? s.status) === 'approved')
  const requested = request.days
  const granted = request.approvedDays ?? request.days
  const paid = request.isPaid
  const comment = step?.comments?.trim()

  const items: { label: string; value: string; tone?: string }[] = [
    {
      label: 'Siku zilizoidhinishwa · Days granted',
      value: granted !== requested ? `${granted} (requested ${requested})` : String(granted),
      tone: granted !== requested ? 'text-amber-700 dark:text-amber-400' : undefined,
    },
    {
      label: 'Malipo · Payment',
      value: paid === true ? 'Paid leave' : paid === false ? 'Unpaid leave' : 'Not set',
    },
    { label: 'Kuanza · Leave starts', value: request.startDate ? fmtShort(request.startDate) : '—' },
    { label: 'Kurudi kazini · Returns to work', value: request.endDate ? fmtShort(request.endDate) : '—' },
  ]

  return (
    <div className="rounded-xl border border-teal-200 bg-teal-50/70 dark:border-teal-900/60 dark:bg-teal-950/20 px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-teal-800 dark:text-teal-300">
        <ClipboardCheck className="h-3.5 w-3.5" /> Tathmini ya HR · HR assessment
      </p>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {items.map((it) => (
          <div key={it.label}>
            <dt className="text-[10px] text-muted-foreground">{it.label}</dt>
            <dd className={`text-[13px] font-semibold text-foreground ${it.tone ?? ''}`}>{it.value}</dd>
          </div>
        ))}
      </dl>
      {step && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          {stepPosition(step, employees)} · {step.assigneeName}{step.actedAt ? ` · ${fmtShort(step.actedAt)}` : ''}
        </p>
      )}
      <p className="mt-1 flex items-start gap-1 text-[12px] text-muted-foreground">
        <MessageSquareText className="mt-0.5 h-3 w-3 shrink-0" />
        <span className="whitespace-pre-wrap">{comment ? comment : '(hakuna maoni ya HR · no HR comment recorded)'}</span>
      </p>
    </div>
  )
}
