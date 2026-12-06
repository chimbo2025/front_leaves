'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useLeave } from '@/components/leave/leave-context'
import { Panel, Btn, Modal, SelectInput, TextInput } from '@/components/leave/shared'
import { leaveApi, type LeavePaymentCaseDto } from '@/lib/leave-api'
import { fmtShort, type LeaveRequest } from '@/lib/leave'

/**
 * Payment case workflow: HR reviews annual-leave payment cases and sends them
 * to Accounting, who receive and settle them. Each action is gated by its own
 * leave_payments permission; with none of them the panel renders nothing.
 */
export function PaymentCasesPanel() {
  const { requests, employees, annualTypeId, can } = useLeave()
  const canCreate = can('leave_payments', 'create')
  const canReview = can('leave_payments', 'review')
  const canApprove = can('leave_payments', 'approve')
  const canReject = can('leave_payments', 'reject')
  const canReceive = can('leave_payments', 'receive')
  const canProcess = can('leave_payments', 'process')
  const canOperate = canCreate || canReview || canApprove || canReject || canReceive || canProcess
  const [cases, setCases] = useState<LeavePaymentCaseDto[]>([])
  const [statusFilter, setStatusFilter] = useState('all')
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [createTarget, setCreateTarget] = useState<LeaveRequest | null>(null)
  const [salaryAmount, setSalaryAmount] = useState('')
  const [salaryBasis, setSalaryBasis] = useState('monthly_salary')
  const [createBusy, setCreateBusy] = useState(false)
  // One row link opens everything for that case; the old design printed up to
  // two action buttons in every row (the "button soup" the mockup removed).
  const [manageTarget, setManageTarget] = useState<LeavePaymentCaseDto | null>(null)

  const loadCases = async () => {
    if (!canOperate) return
    setLoading(true)
    try {
      const response = await leaveApi.leavePayments.list()
      setCases(response.data)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Kesi za malipo hazikuweza kupakiwa.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void loadCases() }, [canOperate])
  if (!canOperate) return null

  const approvedAnnual = requests
    .filter((r) => r.leaveTypeId === annualTypeId && r.status === 'approved' && r.days > 0)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const existingRequestIds = new Set(cases.map((c) => c.leave_request_id).filter((id): id is number => id !== null))
  const visibleCases = cases.filter((item) => statusFilter === 'all' || item.status === statusFilter)
  const employeeName = (id: string | null) => employees.find((e) => e.id === id)?.name ?? id ?? 'Former employee'
  const requestRef = (id: number | null) => requests.find((r) => String(r.id) === String(id))?.ref ?? (id ? `Request #${id}` : '—')

  const prepareCase = async (request: LeaveRequest) => {
    if (existingRequestIds.has(Number(request.id))) {
      toast.info('Kesi ya malipo tayari ipo kwa ombi hili la likizo.')
      return
    }
    try {
      const { data } = await leaveApi.requests.approvalInsight(request.id)
      if (!data.payment_eligible) {
        toast.info(data.annual_request_number
          ? `Ombi la mwaka #${data.annual_request_number} halilipwi chini ya kanuni ya kila ombi la pili.`
          : 'Ustahiki wa malipo haukuweza kubainishwa.')
        return
      }
      setCreateTarget(request)
      setSalaryAmount('')
      setSalaryBasis('monthly_salary')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Ustahiki wa malipo haukuweza kukaguliwa.')
    }
  }

  const createPaymentCase = async () => {
    if (!createTarget || Number(salaryAmount) <= 0) return
    setCreateBusy(true)
    try {
      await leaveApi.leavePayments.create({
        employee_id: createTarget.employeeId,
        leave_type_id: createTarget.leaveTypeId,
        leave_request_id: Number(createTarget.id),
        payment_type: 'leave_encashment',
        salary_basis: salaryBasis,
        salary_amount: Number(salaryAmount),
        days: createTarget.days,
        eligible_days: createTarget.days,
        currency: 'TZS',
        idempotency_key: `annual-encashment:${createTarget.id}`,
      })
      toast.success('Kesi ya malipo imeundwa. Iwasilishe kwa ukaguzi wa HR ukiwa tayari.')
      setCreateTarget(null)
      await loadCases()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Kesi ya malipo haikuweza kuundwa.')
    } finally {
      setCreateBusy(false)
    }
  }

  const transition = async (id: number, action: () => Promise<unknown>, success: string) => {
    setBusyId(id)
    try {
      await action()
      toast.success(success)
      setManageTarget(null)
      await loadCases()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Kesi ya malipo haikuweza kusasishwa.')
    } finally {
      setBusyId(null)
    }
  }

  const rejectCase = (item: LeavePaymentCaseDto, payment: boolean) => {
    const reason = window.prompt(payment ? 'Reason for rejecting payment' : 'Reason for rejecting HR review')?.trim()
    if (!reason) return
    void transition(item.id, () => payment ? leaveApi.leavePayments.rejectPayment(item.id, reason) : leaveApi.leavePayments.reject(item.id, reason), 'Payment case updated.')
  }

  // Re-read the live row so the dialog reflects the latest status/amounts.
  const manage = manageTarget ? cases.find((c) => c.id === manageTarget.id) ?? manageTarget : null
  const manageActions = manage ? [
    manage.status === 'pending' && canCreate ? { label: 'Submit to HR', run: () => transition(manage.id, () => leaveApi.leavePayments.submit(manage.id), 'Sent for HR review.') } : null,
    manage.status === 'under_hr_review' && canApprove ? { label: 'Approve', run: () => transition(manage.id, () => leaveApi.leavePayments.approve(manage.id), 'Payment eligibility approved.') } : null,
    manage.status === 'under_hr_review' && canReject ? { label: 'Reject', run: () => rejectCase(manage, false) } : null,
    manage.status === 'hr_approved' && canReview ? { label: 'Send to Accounting', run: () => transition(manage.id, () => leaveApi.leavePayments.sendToAccounting(manage.id), 'Sent to Accounting.') } : null,
    manage.status === 'sent_to_accounting' && canReceive ? { label: 'Receive', run: () => transition(manage.id, () => leaveApi.leavePayments.receive(manage.id), 'Received by Accounting.') } : null,
    manage.status === 'processing' && canProcess ? { label: 'Mark paid', run: () => transition(manage.id, () => leaveApi.leavePayments.markPaid(manage.id), 'Marked as paid.') } : null,
    ['sent_to_accounting', 'processing'].includes(manage.status) && canProcess ? { label: 'Reject payment', run: () => rejectCase(manage, true) } : null,
  ].filter((a): a is { label: string; run: () => void } => a !== null) : []

  return (
    <div className="space-y-5">
      {canCreate && (
        <Panel title="Annual leave payment eligibility" subtitle="Only every second approved annual-leave request in an employee’s service year is eligible to be submitted for HR/payment review.">
          {approvedAnnual.length === 0 ? (
            <p className="text-xs text-muted-foreground">No approved annual leave requests are currently in your request scope.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead><tr className="border-b border-border text-muted-foreground"><th className="py-2 pr-3">Employee</th><th className="py-2 pr-3">Reference</th><th className="py-2 pr-3">Period</th><th className="py-2 pr-3">Days</th><th className="py-2 text-right">Action</th></tr></thead>
                <tbody>{approvedAnnual.map((item) => (
                  <tr key={item.id} className="border-b border-border/60">
                    <td className="py-2 pr-3">{employeeName(item.employeeId)}</td>
                    <td className="py-2 pr-3 font-mono">{item.ref}</td>
                    <td className="py-2 pr-3">{fmtShort(item.startDate)}{item.endDate ? ` → ${fmtShort(item.endDate)}` : ''}</td>
                    <td className="py-2 pr-3">{item.days}</td>
                    <td className="py-2 text-right">{existingRequestIds.has(Number(item.id)) ? <span className="text-muted-foreground">Case exists</span> : <button type="button" onClick={() => void prepareCase(item)} className="text-[12px] font-semibold text-teal-700 dark:text-teal-300 hover:underline whitespace-nowrap" title="Check payment eligibility and create a case">Check →</button>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      <Panel
        title="Payment case workflow"
        subtitle="HR reviews and sends eligible cases to Accounting; Accounting receives and marks them paid. This list contains payment cases, not general leave requests."
        actions={
          <div className="flex items-center gap-2">
            <SelectInput label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All visible</option>
              {['pending', 'under_hr_review', 'hr_approved', 'hr_rejected', 'sent_to_accounting', 'processing', 'paid', 'payment_rejected', 'cancelled'].map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
            </SelectInput>
            <Btn variant="outline" onClick={() => void loadCases()} disabled={loading}>Refresh</Btn>
          </div>
        }
      >
        {loading ? <p className="text-xs text-muted-foreground">Loading payment cases…</p> : visibleCases.length === 0 ? <p className="text-xs text-muted-foreground">No payment cases in this status and scope.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead><tr className="border-b border-border text-muted-foreground"><th className="py-2 pr-3">Employee</th><th className="py-2 pr-3">Leave ref</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Eligible amount</th><th className="py-2 pr-3">Payable amount</th><th className="py-2 text-right">Action</th></tr></thead>
              <tbody>{visibleCases.map((item) => (
                <tr key={item.id} className="border-b border-border/60">
                  <td className="py-2 pr-3">{employeeName(item.employee_id)}</td>
                  <td className="py-2 pr-3 font-mono">{requestRef(item.leave_request_id)}</td>
                  <td className="py-2 pr-3">{item.status.replaceAll('_', ' ')}</td>
                  <td className="py-2 pr-3">{item.eligible_amount ?? '—'} {item.currency ?? ''}</td>
                  <td className="py-2 pr-3">{item.calculated_amount ?? '—'} {item.currency ?? ''}</td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => setManageTarget(item)}
                      className="text-[12px] font-semibold text-teal-700 dark:text-teal-300 hover:underline whitespace-nowrap disabled:opacity-50"
                      title="Open this payment case"
                    >
                      {busyId === item.id ? 'Working…' : 'View →'}
                    </button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>

      <Modal open={createTarget !== null} onClose={() => { if (!createBusy) setCreateTarget(null) }} title="Create annual-leave payment case" subtitle={createTarget ? `${createTarget.ref} · ${employeeName(createTarget.employeeId)}` : ''} size="md" footer={<div className="flex justify-end gap-2"><Btn variant="ghost" onClick={() => setCreateTarget(null)} disabled={createBusy}>Cancel</Btn><Btn onClick={() => void createPaymentCase()} disabled={!createTarget || Number(salaryAmount) <= 0 || createBusy}>{createBusy ? 'Creating…' : 'Create case'}</Btn></div>}>
        <div className="space-y-3">
          <TextInput label="Salary basis" value={salaryBasis} onChange={(e) => setSalaryBasis(e.target.value)} />
          <TextInput label="Salary amount (TZS)" type="number" min="0" value={salaryAmount} onChange={(e) => setSalaryAmount(e.target.value)} />
          <p className="text-xs text-muted-foreground">Payment eligibility is checked again by the server. Creating this case does not mark it paid.</p>
        </div>
      </Modal>

      <Modal
        open={manage !== null}
        onClose={() => setManageTarget(null)}
        title={manage ? `Payment case #${manage.id}` : 'Payment case'}
        subtitle={manage ? `${employeeName(manage.employee_id)} · ${requestRef(manage.leave_request_id)}` : ''}
        size="md"
      >
        {manage && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-[13px]">
              <div>
                <span className="block text-[11px] uppercase tracking-wide text-muted-foreground">Status</span>
                <span className="font-semibold text-foreground">{manage.status.replaceAll('_', ' ')}</span>
              </div>
              <div>
                <span className="block text-[11px] uppercase tracking-wide text-muted-foreground">Eligible amount</span>
                <span className="font-semibold text-foreground">{manage.eligible_amount ?? '—'} {manage.currency ?? ''}</span>
              </div>
              <div>
                <span className="block text-[11px] uppercase tracking-wide text-muted-foreground">Payable amount</span>
                <span className="font-semibold text-foreground">{manage.calculated_amount ?? '—'} {manage.currency ?? ''}</span>
              </div>
              <div>
                <span className="block text-[11px] uppercase tracking-wide text-muted-foreground">Leave request</span>
                <span className="font-semibold text-foreground">{requestRef(manage.leave_request_id)}</span>
              </div>
            </div>
            {manageActions.length === 0 && (
              <p className="text-[12px] text-muted-foreground">No action is available for your role at this stage.</p>
            )}
            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
              <Btn variant="ghost" onClick={() => setManageTarget(null)} disabled={busyId === manage.id}>Close</Btn>
              {manageActions.map((action) => (
                <Btn
                  key={action.label}
                  variant={action.label.includes('Reject') ? 'danger' : action.label === 'Mark paid' ? 'emerald' : 'outline'}
                  onClick={action.run}
                  disabled={busyId === manage.id}
                >
                  {busyId === manage.id ? 'Working…' : action.label}
                </Btn>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
