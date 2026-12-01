'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ShieldCheck, Clock, FileText, Lock, CheckCircle, Printer, MailOpen, Eye } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatDateTime,
  getEmployee,
  getZone,
  getDept,
  policyEffectiveAt,
  fmtShort,
  type LeaveRequest,
  type ApprovalStep,
} from '@/lib/leave'
import { Avatar, StatusPill, TypePill, Modal, Btn } from '@/components/leave/shared'
import { useLeave } from '@/components/leave/leave-context'
import { LetterView, RequestLetterView, printLetter } from '@/components/leave/letter-view'
import { HandoverPanel } from '@/components/leave/handover-panel'
import { leaveApi, type SignatureSeal, type ChainItem } from '@/lib/leave-api'

const STEP_TONE: Record<string, { dot: string; text: string; bg: string }> = {
  approved: { dot: 'bg-emerald-500', text: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-950/40' },
  queued: { dot: 'bg-sky-400', text: 'text-sky-700 dark:text-sky-300', bg: 'bg-sky-50 dark:bg-sky-950/40' },
  rejected: { dot: 'bg-rose-500', text: 'text-rose-600 dark:text-rose-400', bg: 'bg-rose-50 dark:bg-rose-950/40' },
  returned: { dot: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-50 dark:bg-amber-950/40' },
  escalated: { dot: 'bg-orange-500', text: 'text-orange-600 dark:text-orange-400', bg: 'bg-orange-50 dark:bg-orange-950/40' },
  pending: { dot: 'bg-zinc-400', text: 'text-muted-foreground', bg: 'bg-muted/40' },
}

export function RequestDetail({ request, isHr = false, actions }: { request: LeaveRequest; isHr?: boolean; actions?: ReactNode }) {
  // The employee, leave type and policy all live in the database now. A row
  // can be missing (a deleted staff member, a removed leave type, a type with
  // no published policy) — render gracefully instead of throwing in render.
  const { employees, employeeId } = useLeave()
  const emp = employees.find((e) => e.id === request.employeeId) ?? getEmployee(request.employeeId)
  const policy = policyEffectiveAt(request.leaveTypeId, request.submittedAt ?? request.createdAt)
  const zone = emp ? getZone(emp.zoneId) : undefined
  const dept = emp ? getDept(emp.departmentId) : undefined
  const org = request.employeeOrg
  const employeeName = emp?.name ?? org?.name ?? request.employeeId
  const employeeTitle = (emp?.title ?? org?.title ?? '—') === 'No position assigned' ? '—' : (emp?.title ?? org?.title ?? '—')

  // The approval chain should show each approver's position title, not the
  // internal workflow role. Fall back to the role label when no position is
  // recorded for that person (e.g. a shared-queue step with no assignee yet).
  const positionForStep = (step: ApprovalStep) => {
    const person = step.assigneeId
      ? employees.find((e) => e.id === step.assigneeId)
      : employees.find((e) => e.name === step.assigneeName)
    return person?.title?.trim() || step.roleLabel
  }
  const employeeOrgLabel =
    dept?.name ?? org?.department ?? org?.division ?? org?.unit ?? '—'
  const employeeZoneLabel = zone?.name ?? org?.zone ?? '—'
  const visibleDocs = isHr ? request.documents : request.documents.filter((d) => !d.restricted)

  // Which document the preview modal is showing. The employee application
  // letter and the HR response letter are two distinct documents and are
  // never rendered by the same component.
  const [letterKind, setLetterKind] = useState<'request' | 'response' | null>(null)
  const letterHostRef = useRef<HTMLDivElement>(null)
  // Approval signature seals for this request — fetched lazily when the
  // letter is first opened. Seals are per-decision; the letter matches
  // them to signers by employee id. A caller without read access simply
  // sees the blank signature rules (same as before signatures existed).
  const [signatures, setSignatures] = useState<SignatureSeal[]>([])
  // Resolved chain, used by the letter only before the first decision is
  // recorded (no persisted assignment rows exist yet at that point).
  const [chain, setChain] = useState<ChainItem[]>([])

  useEffect(() => {
    if (letterKind === null) return
    let cancelled = false
    leaveApi.requests
      .signaturesFor(request.id)
      .then((res) => { if (!cancelled) setSignatures(res.data) })
      .catch(() => { if (!cancelled) setSignatures([]) })
    leaveApi.requests
      .workflow(request.id)
      .then((res) => { if (!cancelled) setChain(res.data) })
      .catch(() => { if (!cancelled) setChain([]) })
    return () => { cancelled = true }
  }, [letterKind, request.id])

  const printLetterNow = () => {
    const page = letterHostRef.current?.querySelector<HTMLElement>('.letter-page')
    if (page) printLetter(page)
  }

  const hasResponseLetter =
    Boolean(request.letterBody?.trim()) ||
    Boolean(request.letterIssuedAt) ||
    request.status === 'approved'

  return (
    <div className="space-y-5">
      {/* Two separate documents: the employee's application letter (always
          available) and the DPP response letter (only once the chain has
          completed). Each opens its own document design. */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-warm dark:bg-muted/30 px-3.5 py-2.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <MailOpen className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <p className="text-[11px] text-muted-foreground truncate">
            Barua ya ombi (Swahili) — sahihi na chapa ya hali ya sasa, tayari kuchapisha.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Btn variant="outline" onClick={() => setLetterKind('request')}>
            <FileText className="h-3.5 w-3.5" /> Barua ya ombi
          </Btn>
          {hasResponseLetter && (
            <Btn variant="outline" onClick={() => setLetterKind('response')}>
              <FileText className="h-3.5 w-3.5" /> Barua ya majibu
            </Btn>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="col-span-2 rounded-xl border border-border bg-secondary/50 p-3.5">
          <div className="flex items-center gap-3">
            <Avatar id={emp?.id ?? request.employeeId} size="lg" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground leading-tight truncate">{employeeName}</p>
              <p className="text-[12px] text-muted-foreground truncate">{employeeTitle}</p>
              <p className="text-[11px] text-muted-foreground truncate">{employeeZoneLabel} · {employeeOrgLabel}</p>
            </div>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-secondary/50 p-3.5">
          <p className="text-[11px] text-muted-foreground">Reference</p>
          <p className="text-sm font-semibold text-foreground font-mono mt-0.5">{request.ref}</p>
          <StatusPill className="mt-2" status={request.status} />
        </div>
        <div className="rounded-xl border border-border bg-secondary/50 p-3.5">
          <p className="text-[11px] text-muted-foreground">Leave type</p>
          <div className="mt-1"><TypePill leaveTypeId={request.leaveTypeId} showName /></div>
          <p className="text-[11px] text-muted-foreground mt-1.5">{policy ? `Policy v${policy.version}` : 'No policy on file'}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl border border-border p-3.5">
          <p className="text-[11px] text-muted-foreground">Start</p>
          <p className="text-sm font-semibold text-foreground mt-0.5">{fmtShort(request.startDate)}</p>
        </div>
        <div className="rounded-xl border border-border p-3.5">
          <p className="text-[11px] text-muted-foreground">End</p>
          <p className="text-sm font-semibold text-foreground mt-0.5">{request.endDate ? fmtShort(request.endDate) : <span className="font-normal text-muted-foreground">TBD — set at approval</span>}</p>
        </div>
        <div className="rounded-xl border border-border p-3.5">
          <p className="text-[11px] text-muted-foreground">Duration</p>
          <p className="text-sm font-semibold text-foreground mt-0.5">{request.days ? `${request.days} day${request.days === 1 ? '' : 's'}` : <span className="font-normal text-muted-foreground">TBD — set at approval</span>}</p>
        </div>
        <div className="rounded-xl border border-border p-3.5">
          <p className="text-[11px] text-muted-foreground">Submitted</p>
          <p className="text-sm font-semibold text-foreground mt-0.5">{request.submittedAt ? fmtShort(request.submittedAt) : '—'}</p>
        </div>
      </div>

      {request.isPaid !== undefined && request.isPaid !== null && (
        <div className="rounded-xl border border-border p-3.5">
          <p className="text-[11px] text-muted-foreground">Malipo / Payment</p>
          <p className={`text-sm font-semibold mt-0.5 ${request.isPaid ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>{request.isPaid ? 'Inalipwa / Paid' : 'Bila malipo / Unpaid'}</p>
        </div>
      )}

      <HandoverPanel request={request} />

      <div className="rounded-xl border border-border p-4">
        {request.status === 'approved' && request.isPaid && (
          <p className={`mb-3 rounded-lg border px-3 py-2 text-[12px] font-semibold ${request.paidMarkedAt ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300' : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'}`}>
            {request.paidMarkedAt
              ? `Imelipwa / Paid: ${formatDateTime(request.paidMarkedAt)} · ${request.paidMarkedByName ?? ''}`
              : 'Malipo yanasubiri uthibitisho wa uhasibu / Payment awaiting Finance'}
          </p>
        )}
        <p className="text-[11px] text-muted-foreground uppercase tracking-wide font-semibold mb-2">Reason</p>
        {request.leaveReasonName && (
          <p className="text-sm font-semibold text-foreground mb-1">{request.leaveReasonName}</p>
        )}
        {request.destinationCountry && (
          <p className="text-[12px] text-amber-700 dark:text-amber-300 mb-1">Nje ya nchi / Outside the country: {request.destinationCountry}</p>
        )}
        <p className="text-sm text-foreground leading-relaxed">
          {request.reason?.trim() || 'Hakuna sababu iliyotolewa. / No reason given.'}
        </p>
      </div>

      <div className="rounded-xl border border-border p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-[11px] text-muted-foreground uppercase tracking-wide font-semibold">Documents ({visibleDocs.length})</p>
          {!isHr && request.documents.some((d) => d.restricted) && (
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <Lock className="h-3 w-3" /> Restricted docs visible to HR only
            </span>
          )}
        </div>
        {visibleDocs.length === 0 ? (
          <p className="text-xs text-muted-foreground">No documents attached.</p>
        ) : (
          <ul className="space-y-2">
            {visibleDocs.map((d) => (
              <li key={d.id} className="flex items-center gap-3 rounded-lg border border-border bg-secondary/50 px-3 py-2">
                <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-foreground truncate">{d.name}</p>
                  <p className="text-[11px] text-muted-foreground truncate">{d.type} · {d.size} · uploaded by {d.uploadedByLabel}</p>
                </div>
                <button
                  type="button"
                  onClick={() => { void leaveApi.requests.viewDocument(request.id, d.id).catch(() => {}) }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-card"
                >
                  <Eye className="h-3 w-3" /> View
                </button>
                {d.restricted && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                    <ShieldCheck className="h-3 w-3" /> Restricted
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-xl border border-border p-4">
        <div className="flex items-center gap-1.5 mb-3">
          <Clock className="h-3.5 w-3.5 text-muted-foreground" />
          <p className="text-[11px] text-muted-foreground uppercase tracking-wide font-semibold">Approval chain</p>
        </div>
        <ol className="space-y-0">
          {request.steps.map((s, idx) => {
            // An assignment is always stored `done` once acted on; the real
            // outcome (approved / returned / rejected) lives on the decision.
            // Prefer it so a rejected step is not rendered as "approved" and
            // its reason is not hidden from the requester.
            const state = s.decision === 'rejected' || s.decision === 'returned' || s.decision === 'approved'
              ? s.decision
              : s.status
            const tone = STEP_TONE[state] ?? STEP_TONE.pending
            return (
              <li key={s.order} className="relative pl-6 pb-5 last:pb-0">
                {idx < request.steps.length - 1 && <span className="absolute left-[9px] top-5 bottom-0 w-px bg-border" />}
                <span className={cn('absolute left-[5px] top-[5px] h-2.5 w-2.5 rounded-full ring-2 ring-card', tone.dot)} />
                <div className={cn('rounded-lg px-3 py-2 border border-border', tone.bg)}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[13px] font-semibold text-foreground">{positionForStep(s)}</p>
                    <span className={cn('text-[11px] font-semibold uppercase tracking-wide', tone.text)}>
                      {state.toUpperCase().replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-[12px] text-muted-foreground mt-0.5">
                    {s.assigneeName} {s.via === 'delegation' && <span className="text-amber-600 dark:text-amber-400">(via delegation)</span>}
                    {' · '}Due {fmtShort(s.dueAt)}
                  </p>
                  {s.comments && (employeeId !== request.employeeId || state === 'returned' || state === 'rejected') && (
                    <p className="text-[12px] text-foreground mt-1.5 border-t border-border/60 pt-1.5 whitespace-pre-wrap">
                      <span className="text-muted-foreground">
                        {state === 'rejected'
                          ? 'Sababu ya kukataa / Reason for rejection: '
                          : state === 'returned'
                            ? 'Sababu ya kurudisha / Reason for return: '
                            : 'Maoni ya mwidhinishaji / Decision comment: '}
                      </span>{s.comments}
                    </p>
                  )}
                  {s.actedAt && <p className="text-[11px] text-muted-foreground mt-1">Acted {fmtShort(s.actedAt)}</p>}
                </div>
              </li>
            )
          })}
        </ol>
      </div>

      {/* Approval signature display */}
      {request.signaturePath && (
        <div className="rounded-xl border border-border p-4 mt-4">
          <div className="flex items-center gap-1.5 mb-3">
            <CheckCircle className="h-3.5 w-3.5 text-emerald-600" />
            <p className="text-[11px] text-muted-foreground uppercase tracking-wide font-semibold">Approval signature</p>
          </div>
          <div className="relative">
            <img
              src={request.signaturePath}
              alt="Approval signature"
              className="w-full max-w-[200px] rounded-lg border border-border"
              style={{ maxHeight: '300px', objectFit: 'contain' }}
            />
            {!isHr && request.signatureHash && (
              <div className="absolute top-2 right-2 bg-emerald-500/10 text-emerald-600 text-xs px-2 py-1 rounded">
                <CheckCircle className="w-2.5 h-2.5 inline mr-1" /> Verified
              </div>
            )}
          </div>
        </div>
      )}

      {/* Decision actions (Kubali / Irudishe / Kataa) pinned to the bottom of
          the modal so the chain reads, then the approver decides. */}
      {actions ? (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
          {actions}
        </div>
      ) : null}

      <Modal
        open={letterKind !== null}
        onClose={() => setLetterKind(null)}
        title={
          letterKind === 'request'
            ? 'Barua ya Ombi la Likizo'
            : 'Barua ya Majibu'
        }
        subtitle={
          letterKind === 'request'
            ? 'Hati rasmi ya maombi kwa Kiswahili — inaonyesha hali ya sasa, sahihi na sehemu ya uidhinishaji.'
            : 'Barua rasmi ya majibu ya Mkurugenzi wa Mashtaka — inaonyesha uamuzi, siku zilizoidhinishwa na nakala.'
        }
        size="xl"
        footer={
          <div className="flex items-center justify-between w-full gap-3">
            <p className="text-[11px] text-muted-foreground hidden sm:block">
              {letterKind === 'response'
                ? 'Imeandaliwa na kitengo cha TEHAMA Afisa Mkurugenzi wa Mashtaka'
                : 'Imeandaliwa na Mfumo wa Usimamizi wa Likizo — DPP Zanzibar'}
            </p>
            <Btn onClick={printLetterNow}>
              <Printer className="h-3.5 w-3.5" /> Chapisha / Print
            </Btn>
          </div>
        }
      >
        <div ref={letterHostRef} className="overflow-x-auto pb-1">
          {letterKind === 'request' ? (
            <RequestLetterView request={request} signatures={signatures} chain={chain} />
          ) : (
            <LetterView request={request} signatures={signatures} chain={chain} />
          )}
        </div>
      </Modal>
    </div>
  )
}
