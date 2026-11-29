'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  X,
  AlertTriangle,
  Info,
  Send,
  Paperclip,
  Eye,
  RotateCcw,
  ArchiveX,
  Pencil,
  Plus,
  ClipboardList,
  Hourglass,
  TrendingUp,
  Wallet,
  CalendarClock,
  Sparkles,
  ChevronRight,
  Repeat,
  Siren,
  Trash2,
  Printer,
  Handshake,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import {
  TODAY,
  addDays,
  dayCount,
  fmtShort,
  fmt,
  tenureMonths,
  policyEffectiveAt,
  statusLabel,
  getDept,
  generateEmployeeRequestLetterBody,
  type ApprovalStep,
  type LeaveRequest,
  type LetterData,
  type LeaveRequestData,
  type Status,
  type LeaveType,
  type Delegation,
  type WorkflowDef,
} from '@/lib/leave'
import { ApiError, leaveApi, type ApprovalInsight, type ChainItem } from '@/lib/leave-api'
import { useLeave, type EmployeeRow } from '@/components/leave/leave-context'
import {
  Avatar,
  StatusPill,
  TypePill,
  SectionHeading,
  Panel,
  EmptyState,
  Modal,
  TextInput,
  SelectInput,
  TextArea,
  TableToolbar,
  RowMenu,
  ConfirmModal,
  StatCard,
  Btn,
  Pagination,
  usePaged,
  Tabs,
  type RowMenuItem,
} from '@/components/leave/shared'
import { RequestDetail } from '@/components/leave/request-detail'
import { ApprovalModal } from '@/components/leave/approval-modal'
import { HrProcessingModal } from '@/components/leave/hr-processing-modal'
import { PreviousDecisions } from '@/components/leave/previous-decisions'
import { RequestLetterView } from '@/components/leave/views/request-letter-view'
import { LetterView, printLetter } from '@/components/leave/views/letter-view'

/** Return-date control applies to the last approver in the chain, regardless of role. */
function getLastStepRole(request: LeaveRequest): string | null {
  const steps = request.steps
  if (!steps.length) return null
  const last = steps[steps.length - 1]
  return last.roleLabel ?? String(last.role ?? '') ?? null
}

interface PartState {
  employeeId: string
  leaveTypeId: string
  startDate: string
  endDate: string
  reason: string
  requestBody: string
  documentName: string
  documentFiles: File[]
  repeat: 'once' | 'weekly' | 'monthly'
  repeatCount: number
  isHalfDay: boolean
  emergency: boolean
  emergencyReason: string
}

function addMonths(isoDate: string, n: number): string {
  const d = new Date(isoDate.slice(0, 10) + 'T00:00:00')
  d.setDate(1)
  d.setMonth(d.getMonth() + n)
  const targetDay = Number(isoDate.slice(8, 10))
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(targetDay, last))
  return d.toISOString().slice(0, 10)
}

function expandRecurrence(form: PartState): { startDate: string; endDate: string }[] {
  const out: { startDate: string; endDate: string }[] = []
  const n = form.repeat === 'once' ? 1 : form.repeatCount
  for (let i = 0; i < n; i++) {
    const startDate = form.repeat === 'monthly' ? addMonths(form.startDate, i) : addDays(form.startDate, i * 7)
    out.push({ startDate, endDate: '' })
  }
  return out
}

export function RequestsView({ onNavigate }: { onNavigate?: (v: string) => void } = {}) {
  const {
    employee,
    employeeId,
    supervisorMode,
    canViewEmployee,
    employees,
    requests,
    delegations,
    workflowDefs,
    leaveTypes,
    policies,
    pendingApprovals,
    typeOf,
    balanceFor,
    submitRequest,
    updateRequest,
    decide,
    resubmit,
    withdrawRequest,
    submitDraft,
    deleteDraft,
    forceDeleteRequest,
    can,
    eligibility,
    orgEligibility,
    annualTypeId,
    rolesOf,
  } = useLeave()

  const [createOpen, setCreateOpen] = useState(false)
  const [tab, setTab] = useState('requests')
  const [form, setForm] = useState<PartState>({
    employeeId: supervisorMode ? employees[0]?.id : employeeId,
    leaveTypeId: annualTypeId ?? leaveTypes[0]?.id ?? '',
    startDate: addDays(TODAY, 21),
    endDate: addDays(TODAY, 30),
    reason: '',
    requestBody: '',
    documentName: '',
    documentFiles: [],
    repeat: 'once',
    repeatCount: 2,
    isHalfDay: false,
    emergency: false,
    emergencyReason: '',
  })
  const [search, setSearch] = useState('')
  // Filter off a debounced copy so typing doesn't re-run the row filter (with
  // its employee lookups) on every keystroke.
  const [debouncedSearch, setDebouncedSearch] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 200)
    return () => clearTimeout(t)
  }, [search])

  // Supervisor mode defaults the applicant to the first staff member, but the
  // list arrives asynchronously — the initial state may have captured an empty
  // list. Seed it once employees load so the picker and policy checks have a
  // real subject.
  useEffect(() => {
    if (supervisorMode && !form.employeeId && employees[0]?.id) {
      setForm((f) => ({ ...f, employeeId: employees[0].id }))
    }
  }, [supervisorMode, employees, form.employeeId])
  const [typeFilter, setTypeFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [detail, setDetail] = useState<LeaveRequest | null>(null)
  const [editTarget, setEditTarget] = useState<LeaveRequest | null>(null)
  const [editForm, setEditForm] = useState<PartState>(form)
  const [deleteTarget, setDeleteTarget] = useState<LeaveRequest | null>(null)
  const [deleteReason, setDeleteReason] = useState('')
  const [forceDeleteTarget, setForceDeleteTarget] = useState<LeaveRequest | null>(null)
  const [forceDeleteReason, setForceDeleteReason] = useState('')
  const [approveTarget, setApproveTarget] = useState<{ request: LeaveRequest; stepOrder: number; isFinalStep: boolean } | null>(null)
  const [showApproveRequestLetter, setShowApproveRequestLetter] = useState(false)
  const [approveReturnDate, setApproveReturnDate] = useState(TODAY)
  const [approveIsPaid, setApproveIsPaid] = useState(true)
  const [approveReferenceNumber, setApproveReferenceNumber] = useState('')
  const [approveLetterBody, setApproveLetterBody] = useState('')
  const [showPreviewLetter, setShowPreviewLetter] = useState(false)
  // Same signature ceremony as the Approvals queue: the API refuses
  // signature-less approvals, so every Grant path must collect one first.
  // The dialog opens only when the approver presses Grant, after they have
  // read the file and written any comment.
  const [signatureOpen, setSignatureOpen] = useState(false)
  const [decisionTarget, setDecisionTarget] = useState<{ request: LeaveRequest; decision: 'returned' | 'rejected' } | null>(null)
  const [decisionReason, setDecisionReason] = useState('')
  const [approvalInsight, setApprovalInsight] = useState<ApprovalInsight | null>(null)
  const [approvalInsightLoading, setApprovalInsightLoading] = useState(false)
  const [approveComment, setApproveComment] = useState('')
  // HR is the final processing step: write + dispatch the response letter
  // before the signature ceremony records the approval.
  const [hrOpen, setHrOpen] = useState(false)
  const [pendingLetter, setPendingLetter] = useState<LetterData | null>(null)
  const resetSignature = () => {
    setSignatureOpen(false)
    setApproveComment('')
    setApproveIsPaid(true)
    setHrOpen(false)
    setPendingLetter(null)
    setApproveReferenceNumber('')
    setApproveLetterBody('')
    setShowPreviewLetter(false)
  }

  const requestDecision = (r: LeaveRequest, decision: 'returned' | 'rejected') => {
    if (!nextPending(r)) return
    setDecisionReason('')
    setDecisionTarget({ request: r, decision })
  }

  const submitDecision = () => {
    if (!decisionTarget) return
    const step = nextPending(decisionTarget.request)
    if (!step) return
    const reason = decisionReason.trim()
    if (reason.length < 3) return
    decide(decisionTarget.request.id, step.order, decisionTarget.decision, reason)
    setDecisionTarget(null)
    setDecisionReason('')
  }

  useEffect(() => {
    if (!approveTarget?.isFinalStep) {
      setApprovalInsight(null)
      setApprovalInsightLoading(false)
      return
    }
    let cancelled = false
    setApprovalInsight(null)
    setApprovalInsightLoading(true)
    leaveApi.requests.approvalInsight(approveTarget.request.id)
      .then((response) => { if (!cancelled) setApprovalInsight(response.data) })
      .catch(() => { if (!cancelled) setApprovalInsight(null) })
      .finally(() => { if (!cancelled) setApprovalInsightLoading(false) })
    return () => { cancelled = true }
  }, [approveTarget?.request.id, approveTarget?.isFinalStep])

  const employeeById = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees])

  const scope = useMemo(() => requests.filter((r) => canViewEmployee(r.employeeId)), [requests, canViewEmployee])
  const filtered = useMemo(() => {
    return scope.filter((r) => {
      if (typeFilter !== 'all' && r.leaveTypeId !== typeFilter) return false
      if (statusFilter !== 'all' && r.status !== statusFilter) return false
      const q = debouncedSearch.trim().toLowerCase()
      if (!q) return true
      const emp = (employeeById.get(r.employeeId)?.name ?? r.employeeId).toLowerCase()
      const lt = typeOf(r.leaveTypeId)?.name.toLowerCase() ?? r.leaveTypeId
      return r.ref.toLowerCase().includes(q) || emp.includes(q) || r.reason.toLowerCase().includes(q) || lt.includes(q)
    })
  }, [scope, typeFilter, statusFilter, debouncedSearch, employeeById, typeOf])
  const sorted = useMemo(() => [...filtered].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [filtered])
  const paged = usePaged(sorted, 8)

  const policy = policyEffectiveAt(form.leaveTypeId, TODAY, policies)
  const rawDays = form.endDate ? dayCount(form.startDate, form.endDate) : 0
  const days = form.isHalfDay ? 0.5 : rawDays
  const checks = useMemo(
    () => policyChecks(form, days, employees, requests, policies, leaveTypes, balanceFor),
    [form, days, employees, requests, policies, leaveTypes, balanceFor],
  )

  // Approval-chain preview: the server resolves the chain with the SAME
  // WorkflowResolver submission uses, so the panel shows what will actually
  // be persisted. Scoped officers only — hidden for plain employees, who
  // must not read approver identities before anyone has been asked to act.
  // There is NO client fallback any more: the server preview is authoritative.
  const [preview, setPreview] = useState<
    | { state: 'loading' }
    | { state: 'ready'; steps: ApprovalStep[] }
    | { state: 'denied' }
    | { state: 'failed' }
  >({ state: 'loading' })
  const previewSeq = useRef(0)
  useEffect(() => {
    if (!createOpen || !supervisorMode) {
      setPreview({ state: 'loading' })
      return
    }
    const seq = ++previewSeq.current
    setPreview({ state: 'loading' })
    const t = setTimeout(() => {
      leaveApi.requests
        .preview({
          employee_id: form.employeeId,
          leave_type_id: form.leaveTypeId,
          days: form.endDate ? dayCount(form.startDate, form.endDate) : null,
        })
        .then((res) => {
          if (seq !== previewSeq.current) return
          setPreview({ state: 'ready', steps: res.data.map(toApprovalStep) })
        })
        .catch((err: unknown) => {
          if (seq !== previewSeq.current) return
          if (err instanceof ApiError && err.status === 403) setPreview({ state: 'denied' })
          else setPreview({ state: 'failed' })
        })
    }, 250)
    return () => clearTimeout(t)
  }, [createOpen, supervisorMode, form.employeeId, form.leaveTypeId, form.startDate, form.endDate])

  const activeCount = scope.filter((r) => r.status === 'approved' || r.status === 'under_review').length
  const minePending = pendingApprovals.filter((r) => r.steps.some((s) => s.status === 'pending' && s.assigneeId === employeeId)).length
  const approvedDays = scope.filter((r) => r.status === 'approved').reduce((s, r) => s + r.days, 0)
  const annual = balanceFor(employeeId, annualTypeId)

  const upcoming = scope
    .filter((r) => r.status === 'approved' && r.endDate >= TODAY)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))

  const eligible = leaveTypes
    .map((lt) => {
      const pol = policyEffectiveAt(lt.id, TODAY, policies)
      if (!pol) return null
      const bal = balanceFor(employeeId, lt.id)
      const tenure = tenureMonths(employee.hireDate)
      return { lt, pol, bal, ok: tenure >= pol.minTenureMonths, earliest: addDays(TODAY, pol.minNoticeDays) }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)

  const submit = () => {
    const occurrences = expandRecurrence(form)
    const targetEmployee = employees.find((row) => row.id === form.employeeId)
    const departmentName = (targetEmployee ? getDept(targetEmployee.departmentId)?.name : undefined) ?? 'Afisi Kuu'
    const requestLetterBody =
      form.requestBody.trim() ||
      generateEmployeeRequestLetterBody(departmentName, typeOf(form.leaveTypeId)?.swahili || typeOf(form.leaveTypeId)?.name || form.leaveTypeId)
    const scheduled = occurrences.map((o, i) => ({
      employeeId: form.employeeId,
      leaveTypeId: form.leaveTypeId,
      startDate: o.startDate,
      endDate: '',
      reason: occurrences.length > 1
        ? [`Mara ya ${i + 1} kati ya ${occurrences.length} (${form.repeat})`, form.reason.trim()].filter(Boolean).join(' — ')
        : form.reason,
      requestBody: requestLetterBody || undefined,
      documentName: form.documentName || undefined,
      documentFiles: form.documentFiles,
      isHalfDay: form.isHalfDay,
      emergency: form.emergency,
      emergencyReason: form.emergency ? form.emergencyReason : undefined,
    }))
    scheduled.forEach((input) => submitRequest(input))
    // No success toast here: submitRequest reports the real per-request
    // outcome (submitted vs saved-as-draft). Toasting success up front was
    // how failed submissions masqueraded as done while drafts piled up.
    setForm({
      employeeId: supervisorMode ? employees[0]?.id : employeeId,
      leaveTypeId: annualTypeId ?? leaveTypes[0]?.id ?? '',
      startDate: addDays(TODAY, 21),
      endDate: addDays(TODAY, 30),
      reason: '',
      requestBody: '',
      documentName: '',
      documentFiles: [],
      repeat: 'once',
      repeatCount: 2,
      isHalfDay: false,
      emergency: false,
      emergencyReason: '',
    })
    setCreateOpen(false)
  }

  // Mirrors approvals.tsx: assigned steps always actionable; supervisor-wide
  // action additionally needs an approve-tier capability plus record scope.
  const canApproveAny = can('requests', 'approve') || can('requests', 'approve_zone')
  const canAct = (r: LeaveRequest) =>
    nextPending(r)?.assigneeId === employeeId ||
    (supervisorMode && canApproveAny && canViewEmployee(r.employeeId))
  const nextPending = (r: LeaveRequest) => r.steps.find((s) => s.status === 'pending')

  const openEdit = (r: LeaveRequest) => {
    setEditForm({ employeeId: r.employeeId, leaveTypeId: r.leaveTypeId, startDate: r.startDate, endDate: r.endDate, reason: r.reason, requestBody: r.requestBody ?? '', documentName: '', documentFiles: [], repeat: 'once', repeatCount: 2, isHalfDay: r.isHalfDay ?? false, emergency: r.emergency ?? false, emergencyReason: r.emergencyReason ?? '' })
    setEditTarget(r)
  }

  const saveEdit = () => {
    if (!editTarget) return
    const targetEmployee = employees.find((row) => row.id === editForm.employeeId)
    const departmentName = (targetEmployee ? getDept(targetEmployee.departmentId)?.name : undefined) ?? 'Afisi Kuu'
    updateRequest(editTarget.id, {
      startDate: editForm.startDate,
      endDate: '',
      reason: editForm.reason,
      requestBody:
        editForm.requestBody.trim() ||
        generateEmployeeRequestLetterBody(departmentName, typeOf(editForm.leaveTypeId)?.swahili || typeOf(editForm.leaveTypeId)?.name || editForm.leaveTypeId),
      isHalfDay: editForm.isHalfDay,
    })
    setEditTarget(null)
  }

  const confirmDelete = () => {
    if (!deleteTarget) return
    if (deleteTarget.status === 'draft') {
      // Never submitted → real deletion; the row disappears entirely.
      deleteDraft(deleteTarget.id)
      if (detail?.id === deleteTarget.id) setDetail(null)
    } else {
      withdrawRequest(deleteTarget.id, deleteReason.trim() || 'Removed from active list')
    }
    setDeleteReason('')
  }

  const confirmForceDelete = async () => {
    if (!forceDeleteTarget || forceDeleteReason.trim().length < 3) return
    const target = forceDeleteTarget
    const deleted = await forceDeleteRequest(target.id, forceDeleteReason.trim())
    if (deleted && detail?.id === target.id) setDetail(null)
    setForceDeleteTarget(null)
    setForceDeleteReason('')
  }

  const deletingDraft = deleteTarget?.status === 'draft'
  const approvalAnnualBalance = approveTarget ? balanceFor(approveTarget.request.employeeId, annualTypeId) : null
  const approvalProposedDays = approveTarget && approveReturnDate
    ? dayCount(approveTarget.request.startDate, approveReturnDate)
    : 0

  const currentApprovalStep = approveTarget ? nextPending(approveTarget.request) : undefined
  const lastStepRole = approveTarget ? getLastStepRole(approveTarget.request) : null
  const hrFinal = Boolean(
    approveTarget
    && approveTarget.isFinalStep
    && lastStepRole === 'HR',
  )

  const toHrRequestData = (r: LeaveRequest): LeaveRequestData => ({
    id: r.id,
    employeeName: employeeById.get(r.employeeId)?.name ?? r.employeeId,
    leaveType: typeOf(r.leaveTypeId)?.name ?? r.leaveTypeId,
    startDate: r.startDate,
    endDate: approveReturnDate || r.endDate,
    returnDate: approveReturnDate,
    requestedDays: approvalProposedDays || r.days,
    isPaidLeave: approveIsPaid,
    approvers: r.steps
      .filter((step) => Boolean(step.assigneeId))
      .map((step) => ({
        name: step.assigneeName || '—',
        role: step.roleLabel || String(step.role ?? ''),
        roleCode: step.role,
        id: step.assigneeId,
      })),
  })

  const buildMenu = (r: LeaveRequest): RowMenuItem[] => {
    const items: RowMenuItem[] = [{ icon: Eye, label: 'View details', onClick: () => setDetail(r) }]
    const step = nextPending(r)
    if (canAct(r) && step) {
      items.push({ icon: Check, label: 'Approve', onClick: () => { setApproveTarget({ request: r, stepOrder: step.order, isFinalStep: r.steps.filter((s) => s.status === 'pending').length === 1 }); setApproveReturnDate(r.startDate >= TODAY ? r.startDate : TODAY); setApproveReferenceNumber(r.referenceNumber ?? ''); setApproveLetterBody(r.letterBody ?? `Ombi lako la ${typeOf(r.leaveTypeId)?.name ?? r.leaveTypeId} la mwaka ${new Date().getFullYear()} limeidhinishwa.\n\nKipindi cha likizo: ${fmt(r.startDate)} hadi ${r.endDate ? fmt(r.endDate) : '—'} (${r.days} siku). Tarehe ya kurudi kazini: ${r.endDate ? fmt(r.endDate) : '—'}.\n\nAhsante.`); resetSignature() } })
      items.push({ icon: RotateCcw, label: 'Return to applicant', onClick: () => requestDecision(r, 'returned') })
      items.push({ icon: X, label: 'Reject', tone: 'danger', onClick: () => requestDecision(r, 'rejected') })
    }
    if (r.status === 'draft') {
      // Drafts are private to the applicant: edit, submit for approval, or
      // delete. Once submitted the request is locked for editing. Supervisors
      // with scope over the applicant may act on their behalf.
      if (r.employeeId === employeeId || (supervisorMode && canViewEmployee(r.employeeId))) {
        items.push({ icon: Pencil, label: 'Edit draft', onClick: () => openEdit(r) })
        items.push({ icon: Send, label: 'Submit for approval', onClick: () => submitDraft(r.id) })
        items.push({ icon: ArchiveX, label: 'Delete draft', tone: 'danger', onClick: () => setDeleteTarget(r) })
      }
    } else if (r.status === 'submitted' || r.status === 'under_review') {
      // In the approval chain: no edits, only withdrawal.
      items.push({ icon: ArchiveX, label: 'Withdraw request', tone: 'danger', onClick: () => setDeleteTarget(r) })
    } else if (r.status === 'returned_for_correction') {
      items.push({ icon: Pencil, label: 'Update details', onClick: () => openEdit(r) })
      items.push({ icon: ArchiveX, label: 'Withdraw request', tone: 'danger', onClick: () => setDeleteTarget(r) })
    } else {
      items.push({ icon: ArchiveX, label: 'Delete (history locked)', disabled: true, title: 'Completed requests are kept in the tamper-proof audit trail.' })
    }
    if (can('leave_requests', 'force_delete')) {
      items.push({
        icon: Trash2,
        label: 'Force-delete permanently',
        tone: 'danger',
        onClick: () => { setForceDeleteReason(''); setForceDeleteTarget(r) },
      })
    }
    if (r.status === 'returned_for_correction' && (canViewEmployee(r.employeeId) || r.employeeId === employeeId)) {
      items.push({ icon: RotateCcw, label: 'Resubmit', onClick: () => resubmit(r.id) })
    }
    return items
  }

  const leaveOptions = leaveTypes.map((lt) => ({ value: lt.id, label: `${lt.name} · ${lt.swahili}` }))

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <SectionHeading
        title="Leave requests"
        subtitle="Unda ombi jipya au fuatilia hali ya maombi yaliyopo."
        actions={
          <Btn onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4" /> New leave request
          </Btn>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard icon={ClipboardList} label="Active requests" value={activeCount} hint={supervisorMode ? 'All staff' : 'Your active requests'} tone="teal" />
        <StatCard icon={Hourglass} label="Pending my approval" value={minePending} hint="Awaiting your decision" tone="amber" />
        <StatCard icon={TrendingUp} label="Days approved" value={approvedDays} hint="Approved days in scope" tone="emerald" />
        <StatCard icon={Wallet} label={typeOf(annualTypeId)?.name ?? 'Annual leave'} value={`${annual.remaining}d`} hint={`${annual.used} used of ${annual.accrued}`} tone="sky" />
      </div>

      <Tabs
        tabs={[
          { value: 'requests', label: 'Requests', icon: ClipboardList, badge: sorted.length },
          { value: 'upcoming', label: 'Upcoming approved leave', icon: CalendarClock, badge: upcoming.length },
          { value: 'balances', label: 'Eligibility & balances', icon: Sparkles },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'requests' && (
        <Panel>
          <TableToolbar
            search={search}
            onSearch={setSearch}
            placeholder="Search reference, name, reason…"
            count={sorted.length}
            filters={[
              {
                label: 'Leave type',
                value: typeFilter,
                onChange: setTypeFilter,
                options: [{ value: 'all', label: 'All types' }, ...leaveTypes.map((lt) => ({ value: lt.id, label: lt.name }))],
              },
              {
                label: 'Status',
                value: statusFilter,
                onChange: setStatusFilter,
                options: [
                  { value: 'all', label: 'All statuses' },
                  ...(['submitted', 'under_review', 'returned_for_correction', 'approved', 'rejected', 'withdrawn', 'paused_pending_handover'] as const).map((s) => ({
                    value: s,
                    label: statusLabel(s),
                  })),
                ],
              },
            ]}
          />
          {paged.items.length === 0 ? (
            <EmptyState title="No requests found" hint="Adjust the search or filters, or create a new request." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="py-3 px-5 font-semibold">Employee</th>
                    <th className="py-3 px-3 font-semibold">Reference</th>
                    <th className="py-3 px-3 font-semibold">Type</th>
                    <th className="py-3 px-3 font-semibold">Period</th>
                    <th className="py-3 px-3 font-semibold">Days</th>
                    <th className="py-3 px-3 font-semibold hidden md:table-cell">Comments/Sababu</th>
                    <th className="py-3 px-3 font-semibold">Status</th>
                    <th className="py-3 px-3 font-semibold text-right">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paged.items.map((r) => (
                    <tr key={r.id} className="text-[13px] align-middle group">
                      <td className="py-2.5 px-5">
                        <div className="flex items-center gap-2">
                          <Avatar id={r.employeeId} size="sm" />
                          <span className="font-medium text-foreground">{employees.find((e) => e.id === r.employeeId)?.name ?? r.employeeId}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-muted-foreground whitespace-nowrap">{r.ref}</td>
                      <td className="py-2.5 px-3"><TypePill leaveTypeId={r.leaveTypeId} /></td>
                      <td className="py-2.5 px-3 text-muted-foreground whitespace-nowrap">{fmtShort(r.startDate)} → {r.endDate ? fmtShort(r.endDate) : 'TBD'}</td>
                      <td className="py-2.5 px-3 font-semibold tabular-nums">
                        {r.days ? (Number.isInteger(r.days) ? r.days : '½') : <span className="text-[11px] font-normal text-muted-foreground">—</span>}
                        {r.isHalfDay && <span className="ml-1 text-[9px] font-bold uppercase tracking-wide text-teal-700 dark:text-teal-300">half</span>}
                      </td>
                      <td className="py-2.5 px-3 text-muted-foreground hidden md:table-cell max-w-[220px] truncate">
                        <span className="flex items-center gap-1.5">
                          {r.emergency && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-900 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide">
                              <Siren className="w-2.5 h-2.5" /> emergency
                            </span>
                          )}
                          <span className="truncate">{r.reason}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3"><StatusPill status={r.status as Status} /></td>
                      <td className="py-2.5 px-3 text-right">
                        <RowMenu items={buildMenu(r)} label="Manage" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination
            page={paged.page}
            pageSize={paged.size}
            total={paged.total}
            onPage={paged.setPage}
            onPageSize={paged.setSize}
          />
        </Panel>
      )}

      {tab === 'upcoming' && (
        <Panel
          title="Upcoming approved leave"
          subtitle="Closest sanctioned absence"
          icon={CalendarClock}
        >
          {upcoming.length === 0 ? (
            <EmptyState compact title="Nothing on the horizon" hint="Approved future leaves will appear here." />
          ) : (
            <ul className="space-y-2.5">
              {upcoming.slice(0, 8).map((r) => {
                const lt = typeOf(r.leaveTypeId)
                return (
                  <li key={r.id} className="flex items-center gap-3 rounded-xl border border-border bg-warm dark:bg-muted/30 px-3 py-2.5">
                    <span className={cn('h-2.5 w-2.5 rounded-full shrink-0', lt?.color ?? 'bg-zinc-400')} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-semibold text-foreground truncate">{lt?.name ?? r.leaveTypeId}</p>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {fmt(r.startDate)} → {r.endDate ? fmt(r.endDate) : 'TBD'} · {r.days ? `${r.days}d` : 'TBD'}
                      </p>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      )}

      {tab === 'balances' && (
        <Panel
          title="Ustahiki na salio"
          subtitle={`${employee.name} — ${employee.title}`}
          icon={Sparkles}
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
            <div className="rounded-xl border border-border bg-warm dark:bg-muted/30 px-3 py-2">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Aina za likizo zinazostahili</p>
              <p className="text-[18px] font-bold text-foreground">{eligibility.filter((e) => e.eligible).length}<span className="text-[12px] font-normal text-muted-foreground"> / {eligibility.length}</span></p>
            </div>
            <div className="rounded-xl border border-border bg-warm dark:bg-muted/30 px-3 py-2">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Shirika zima</p>
              <p className="text-[18px] font-bold text-foreground">{orgEligibility?.total_eligible ?? '—'}<span className="text-[12px] font-normal text-muted-foreground"> / {orgEligibility?.total_employees ?? '—'} watumishi</span></p>
            </div>
            <div className="rounded-xl border border-border bg-warm dark:bg-muted/30 px-3 py-2">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Utumishi wako</p>
              <p className="text-[18px] font-bold text-foreground">{tenureMonths(employee.hireDate)} miezi</p>
            </div>
          </div>

          <ul className="space-y-2">
            {leaveTypes.map((lt) => {
              const srv = eligibility.find((e) => e.leave_type_id === lt.id)
              const bal = balanceFor(employeeId, lt.id)
              const pol = policyEffectiveAt(lt.id, TODAY, policies)
              return (
                <li key={lt.id} className={cn('rounded-xl border px-3 py-2', srv?.eligible ? 'border-border bg-warm dark:bg-muted/30' : 'border-dashed border-border')}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-foreground flex items-center gap-2">
                      <span className={cn('h-2 w-2 rounded-full', lt.color)} />
                      {lt.short} {srv && !srv.eligible && <span className="text-[9px] uppercase tracking-wider font-bold text-amber-600 dark:text-amber-400">haistahili</span>}
                    </span>
                    <span className="text-[10px] font-mono text-muted-foreground">{bal.remaining}/{bal.accrued} siku</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    {srv?.eligible
                      ? `Anastahili · juu ${srv.max_days_per_request}d kwa ombi · taarifa ya siku ${srv.min_notice_days}`
                      : srv?.blockers?.length
                        ? srv.blockers.join('; ')
                        : `Inahitaji utumishi wa miezi ${pol?.minTenureMonths ?? '?'}`}
                  </p>
                </li>
              )
            })}
          </ul>
        </Panel>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New leave request"
        subtitle={
          supervisorMode
            ? 'Aina ya likizo, sera, salio na mnyororo wa uidhinishaji vinaendeshwa moja kwa moja.'
            : 'Leave type, policy and balance apply live.'
        }
        size="lg"
        footer={
          <Btn onClick={submit} disabled={false}>
            <Send className="w-3.5 h-3.5" /> Save draft
          </Btn>
        }
      >
        <div className="space-y-5">

          <SelectInput
            label="Leave type"
            value={form.leaveTypeId}
            onChange={(e) => {
              const newLeaveTypeId = e.target.value
              const leaveType = typeOf(newLeaveTypeId)
              const deptName = getDept(employee.departmentId)?.name ?? '—'
              const generated = generateEmployeeRequestLetterBody(deptName, leaveType?.swahili || leaveType?.name || newLeaveTypeId)
              setForm({ ...form, leaveTypeId: newLeaveTypeId, requestBody: generated })
            }}
          >
            {leaveOptions.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </SelectInput>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-warm dark:bg-muted/30 px-3 py-2.5">
            {(() => {
              const lt = typeOf(form.leaveTypeId)
              const bal = balanceFor(form.employeeId, form.leaveTypeId)
              return (
                <>
                  <span className={cn('h-2 w-2 rounded-full', lt?.color ?? 'bg-zinc-400')} />
                  <span className="text-[12px] font-semibold text-foreground">{lt?.name}</span>
                  {(supervisorMode) ? (
                    <>
                      <span className="text-[11px] text-muted-foreground">balance {bal.remaining}/{bal.accrued} days</span>
                      <span className="text-[11px] text-muted-foreground">· policy v{policy?.version ?? '–'}</span>
                    </>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">· policy v{policy?.version ?? '–'}</span>
                  )}
                </>
              )
            })()}
          </div>

          <div className="rounded-xl border border-border bg-warm dark:bg-muted/30 px-3 py-2.5">
            <p className="text-[12px] font-semibold">Next eligible leave</p>
            <p className="text-[11px] text-muted-foreground">Based on hire date: {employee.hireDate ? fmt(employee.hireDate) : '—'}</p>
          </div>
          <TextInput type="date" label="Start date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />

          <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 dark:border-sky-900 dark:bg-sky-950/40">
            <Info className="w-4 h-4 mt-0.5 text-sky-700 dark:text-sky-300 flex-shrink-0" />
            <p className="text-[12px] leading-snug text-foreground/90">
              You propose the <span className="font-semibold">start date</span> only. The approving officer sets the <span className="font-semibold">return date</span> (and therefore the number of days) when the leave is granted.
            </p>
          </div>

          {rolesOf(employeeId).length > 0 && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 dark:border-amber-900 dark:bg-amber-950/40">
              <Handshake className="w-4 h-4 mt-0.5 text-amber-700 dark:text-amber-300 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-[12px] font-semibold text-foreground">Una jukumu la uidhinishaji</p>
                <p className="mt-0.5 text-[11.5px] leading-snug text-foreground/80">
                  Kabla ya kwenda likizo, teua mwakilishi atakayeshughulikia uidhinishaji wako. Ombi la uwakilishi litapelekwa kwa Mamlaka ya Mwisho kwa idhini.
                </p>
                <button
                  type="button"
                  onClick={() => { setCreateOpen(false); onNavigate?.('delegations') }}
                  className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-semibold text-amber-800 underline underline-offset-2 hover:text-amber-900 dark:text-amber-200"
                >
                  Teua mwakilishi / Create delegation <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}

          <p className="text-[12px] text-muted-foreground">Return date set at approval.</p>




          <TextArea
            label="Comments/Sababu"
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            rows={3}
            placeholder="Andika Sababu maalumu ya likizo kama unayo"
          />

          {/* Application letter is rendered inside the letter view itself;
              no separate preview block is needed here. */}

          <div className="rounded-xl border border-border bg-warm dark:bg-muted/30 p-3.5 space-y-3">
            <label className="flex items-center gap-2 text-[12px] text-foreground">
              <input
                type="checkbox"
                checked={form.emergency}
                onChange={(e) => setForm({ ...form, emergency: e.target.checked })}
                className="accent-teal-700"
              />
              <span className="flex items-center gap-1.5 font-semibold">
                <Siren className="w-3.5 h-3.5 text-amber-600" /> Emergency exception
              </span>
              <span className="text-[10px] text-muted-foreground">approval sends a privacy-safe SMS</span>
            </label>
            {form.emergency && (
              <TextInput
                label="Emergency reason"
                hint="Shown to approvers only; withheld from the SMS."
                value={form.emergencyReason}
                onChange={(e) => setForm({ ...form, emergencyReason: e.target.value })}
                placeholder="e.g. urgent family emergency"
              />
            )}
          </div>

          <div>
            <label className="text-[12px] font-semibold text-foreground block mb-1.5">Supporting documents (optional)</label>
            <div className="flex items-center gap-2 rounded-xl border border-dashed border-input px-3 py-2.5">
              <Paperclip className="w-4 h-4 text-muted-foreground" />
              <input
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setForm({ ...form, documentFiles: Array.from(e.target.files ?? []) })}
                className="flex-1 bg-transparent text-sm text-foreground file:mr-2 file:rounded file:border-0 file:bg-teal-50 file:px-2 file:py-1 file:text-[12px] file:font-semibold file:text-teal-700"
              />
            </div>
            {form.documentFiles.length > 0 && (
              <ul className="mt-1 space-y-0.5">
                {form.documentFiles.map((file, i) => (
                  <li key={`${file.name}-${i}`} className="text-[11px] text-muted-foreground">Selected: {file.name}</li>
                ))}
              </ul>
            )}
          </div>

          {supervisorMode && (
            <Panel title="Approval chain" subtitle="Assigned from zone, department, role and duration">
              {(() => {
                if (preview.state === 'loading') {
                  return <p className="text-[12px] text-muted-foreground">Resolving the approval chain…</p>
                }
                if (preview.state === 'denied') {
                  return (
                    <p className="text-[12px] text-amber-700 dark:text-amber-400">
                      You are not authorised to preview this employee's approval chain.
                    </p>
                  )
                }
                if (preview.state === 'failed') {
                  return (
                    <p className="text-[12px] text-rose-700 dark:text-rose-400">
                      Could not resolve the approval chain. The server returned an error.
                    </p>
                  )
                }
                // preview.state === 'ready'
                const steps = preview.steps
                if (steps.length === 0) {
                  return <p className="text-[12px] text-muted-foreground">No workflow defined for this leave type.</p>
                }
                return (
                  <div className="space-y-2">
                    {steps.map((s, i) => (
                      <div key={i} className="flex items-center gap-3 rounded-xl border border-border bg-warm dark:bg-muted/30 px-3 py-2.5">
                        <span className="text-[11px] font-mono text-muted-foreground w-4">{i + 1}</span>
                        <Avatar id={s.assigneeId} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[12px] font-semibold text-foreground truncate">{s.assigneeName}</p>
                          <p className="text-[10px] text-muted-foreground truncate">{s.roleLabel}{s.via === 'delegation' ? ' · via delegation' : ''}</p>
                        </div>
                        {s.role === 'FINAL_AUTHORITY' && (
                          <span className="text-[9px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 shrink-0">final</span>
                        )}
                      </div>
                    ))}
                  </div>
                )
              })()}
            </Panel>
          )}
        </div>
      </Modal>

      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={detail ? `${detail.ref} — application details` : 'Request details'}
        subtitle="Full application, documents and approval chain."
        size="lg"
        footer={
          detail && detail.status === 'draft' && (detail.employeeId === employeeId || (supervisorMode && canViewEmployee(detail.employeeId))) ? (
            <div className="flex flex-wrap items-center gap-2">
              <Btn variant="outline" onClick={() => { const d = detail; setDetail(null); openEdit(d) }}>
                <Pencil className="w-3.5 h-3.5" /> Edit draft
              </Btn>
              <Btn onClick={() => { const d = detail; setDetail(null); submitDraft(d.id) }}>
                <Send className="w-3.5 h-3.5" /> Submit for approval
              </Btn>
            </div>
          ) : detail && canAct(detail) && nextPending(detail) ? (
            <div className="flex flex-wrap items-center gap-2">
              <Btn variant="emerald" onClick={() => { const s = nextPending(detail)!; setApproveTarget({ request: detail, stepOrder: s.order, isFinalStep: detail.steps.filter((step) => step.status === 'pending').length === 1 }); setApproveReturnDate(detail.startDate >= TODAY ? detail.startDate : TODAY); setApproveReferenceNumber(detail.referenceNumber ?? ''); setApproveLetterBody(detail.letterBody ?? `Ombi lako la ${typeOf(detail.leaveTypeId)?.name ?? detail.leaveTypeId} la mwaka ${new Date().getFullYear()} limeidhinishwa.\n\nKipindi cha likizo: ${fmt(detail.startDate)} hadi ${detail.endDate ? fmt(detail.endDate) : '—'} (${detail.days} siku). Tarehe ya kurudi kazini: ${detail.endDate ? fmt(detail.endDate) : '—'}.\n\nAhsante.`); resetSignature(); setDetail(null) }}>
                <Check className="w-3.5 h-3.5" /> Approve
              </Btn>
              <Btn variant="outline" className="border-orange-300 text-orange-700 hover:bg-orange-50 dark:text-orange-300 dark:hover:bg-orange-950" onClick={() => { const d = detail; setDetail(null); requestDecision(d, 'returned') }}>
                <RotateCcw className="w-3.5 h-3.5" /> Return
              </Btn>
              <Btn variant="danger" onClick={() => { const d = detail; setDetail(null); requestDecision(d, 'rejected') }}>
                <X className="w-3.5 h-3.5" /> Reject
              </Btn>
            </div>
          ) : undefined
        }
      >
        {detail ? <RequestDetail request={detail} isHr={can('documents', 'view_medical_documents')} /> : null}
      </Modal>

      <Modal
        open={editTarget !== null}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Update ${editTarget.ref}` : 'Update request'}
        subtitle="Change dates or reason. The approval chain and audit trail are preserved."
        size="md"
        footer={
          <Btn onClick={saveEdit}>
            <Check className="w-3.5 h-3.5" /> Save changes
          </Btn>
        }
      >
        <div className="space-y-4">
          {editTarget && (
            <>
              <div className="flex items-center gap-2.5">
                <Avatar id={editTarget.employeeId} size="sm" />
                <div>
                  <p className="text-[12px] font-semibold text-foreground">{typeOf(editTarget.leaveTypeId)?.name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    Original days: {editTarget.days || '—'} · now would be {editForm.isHalfDay ? '½' : (editForm.endDate ? dayCount(editForm.startDate, editForm.endDate) : 'return set at approval')}
                  </p>
                </div>
              </div>
              <TextInput type="date" label="Start date" value={editForm.startDate} onChange={(e) => setEditForm({ ...editForm, startDate: e.target.value })} />
              <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 dark:border-sky-900 dark:bg-sky-950/40">
                <Info className="w-4 h-4 mt-0.5 text-sky-700 dark:text-sky-300 flex-shrink-0" />
                <p className="text-[12px] leading-snug text-foreground/90">The return date (and therefore number of days) is set by the approving officer when the leave is granted.</p>
              </div>
              <label className="flex items-center gap-2 text-[12px] text-foreground">
                <input type="checkbox" checked={editForm.isHalfDay} onChange={(e) => setEditForm({ ...editForm, isHalfDay: e.target.checked })} className="accent-teal-700" /> Half-day request
              </label>
              <TextArea label="Comments/Sababu" value={editForm.reason} onChange={(e) => setEditForm({ ...editForm, reason: e.target.value })} rows={3} />
            </>
          )}
        </div>
      </Modal>

      <ConfirmModal
        open={deleteTarget !== null}
        onClose={() => { setDeleteTarget(null); setDeleteReason('') }}
        title={deletingDraft ? 'Delete this draft?' : 'Withdraw this request?'}
        confirmLabel={deletingDraft ? 'Delete draft' : 'Withdraw request'}
        message={
          <div className="space-y-3">
            {deletingDraft ? (
              <p>
                {deleteTarget?.ref} was never submitted, so it has no approval history — it will be removed
                completely and will not appear anywhere in the list. The deletion itself is written to the
                audit trail and cannot be undone.
              </p>
            ) : (
              <>
                <p>
                  This will remove {deleteTarget?.ref} from the active list and close its approval chain. The
                  action is written to the audit trail — it cannot be undone.
                </p>
                <input
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="Reason for removal (recorded)"
                  className="w-full h-10 rounded-xl border border-input bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/40"
                />
              </>
            )}
          </div>
        }
        onConfirm={confirmDelete}
      />

      <ConfirmModal
        open={forceDeleteTarget !== null}
        onClose={() => { setForceDeleteTarget(null); setForceDeleteReason('') }}
        title="Force-delete this leave request?"
        confirmLabel="Delete permanently"
        confirmDisabled={forceDeleteReason.trim().length < 3}
        message={
          <div className="space-y-3">
            <p>
              Permanently delete <span className="font-semibold text-foreground">{forceDeleteTarget?.ref}</span> regardless of status or approval history. Documents, payment records and the audit entry are retained. This cannot be undone.
            </p>
            <TextInput
              label="Reason (required; recorded in audit)"
              value={forceDeleteReason}
              onChange={(e) => setForceDeleteReason(e.target.value)}
              placeholder="At least 3 characters"
              maxLength={500}
            />
          </div>
        }
        onConfirm={() => { void confirmForceDelete() }}
      />

      <Modal
        open={approveTarget !== null}
        onClose={() => { setApproveTarget(null); resetSignature(); setShowApproveRequestLetter(false) }}
        title={approveTarget ? `Idhinisha / Approve ${approveTarget.request.ref}` : 'Approve request'}
        subtitle={approveTarget?.isFinalStep && lastStepRole === 'HR' ? 'Mwidhinishaji wa mwisho huweka tarehe ya kurudi kazini na muda wa likizo. / The final approver (HR) sets the return date and granted duration.' : approveTarget?.isFinalStep || lastStepRole ? 'Mwidhinishaji wa mwisho huweka tarehe ya kurudi kazini na mudo wa likizo. / The final approver sets the return date and granted duration.' : 'Rekodi uamuzi wako — tarehe ya kurudi na muda zinahifadhiwa kwa mwidhinishaji wa mwisho. / Record your decision.'}
        size="xl"
      >
        {approveTarget && (
          <>
            <div className="space-y-4">
              <PreviousDecisions steps={approveTarget.request.steps} />
              <div className="rounded-xl border border-border bg-warm dark:bg-muted/30 px-3 py-2.5">
                <p className="text-[12px] font-semibold text-foreground">
                  {typeOf(approveTarget.request.leaveTypeId)?.name} — imependekezwa kuanzia {fmtShort(approveTarget.request.startDate)}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {approveTarget.request.reason || 'Hakuna sababu iliyotolewa. / No reason given.'}
                </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2">
                    <p className="text-[11px] text-muted-foreground">
                      Barua ya ombi la mfanyakazi ipo kwenye hati yake tofauti.
                    </p>
                    <Btn variant="outline" onClick={() => setShowApproveRequestLetter(true)}>
                      Angalia barua ya ombi
                    </Btn>
                  </div>
              </div>
              {approveTarget.isFinalStep && (
                <>
                  <TextInput
                    type="date"
                    label="Tarehe ya kurudi kazini"
                    hint="Siku ambayo mfanyakazi anarudi kazini — siku za likizo huhesabiwa hadi siku inayotangulia."
                    value={approveReturnDate}
                    onChange={(e) => setApproveReturnDate(e.target.value)}
                  />
                  <p className="text-[12px] font-mono text-foreground">
                    {approveReturnDate ? `≈ ${fmtShort(approveTarget.request.startDate)} → ${fmtShort(approveReturnDate)} · siku ${approvalProposedDays}` : 'Weka tarehe ya kurudi ili kutoa likizo.'}
                  </p>
                  <label className="flex items-center gap-2 text-[12px] font-semibold text-foreground">
                    <input type="checkbox" checked={approveIsPaid} onChange={(e) => setApproveIsPaid(e.target.checked)} className="h-4 w-4 rounded border-border" />
                    Likizo hii italipwa / This leave is paid
                  </label>
                </>
              )}
              {/* Insight boxes removed — balance and payment-cycle guidance are no longer shown here. */}
              <TextArea
                label="Maoni ya uamuzi (yanahifadhiwa)"
                value={approveComment}
                onChange={(e) => setApproveComment(e.target.value)}
                rows={2}
                placeholder="Maoni ya hiari kwa mwombaji…"
              />

              {/* Response Letter preparation fields — only the final approver
                  (the officer who actually writes and issues the letter) sees
                  the reference number and letter body. */}
              {approveTarget.isFinalStep && (
                <div className="space-y-3 border-t border-border pt-4">
                  <TextInput
                    label="Kumb. Na / Reference Number"
                    placeholder="Ingiza kumbukumbu ya barua"
                    value={approveReferenceNumber}
                    onChange={(e) => setApproveReferenceNumber(e.target.value)}
                  />
                  {approveReferenceNumber.trim() === '' && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400">Kumb. Na ni lazima.</p>
                  )}

                  <div>
                    <label className="mb-1.5 block text-[12px] font-semibold text-foreground">
                      Maudhui ya Barua ya Majibu / Response Letter Body
                    </label>
                    <textarea
                      value={approveLetterBody}
                      onChange={(e) => setApproveLetterBody(e.target.value)}
                      placeholder="Andika maudhui ya barua ya majibu hapa…"
                      className="min-h-[420px] w-full resize-y rounded-lg border p-4 leading-7"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              {approveTarget.isFinalStep && (
                <Btn
                  variant="outline"
                  type="button"
                  onClick={() => setShowPreviewLetter(true)}
                  disabled={!approveReferenceNumber.trim() || !approveLetterBody.trim()}
                >
                  Hakiki Barua / Preview Letter
                </Btn>
              )}
              <div className="flex items-center gap-2">
                <Btn variant="outline" onClick={() => { setApproveTarget(null); resetSignature() }}>Cancel</Btn>
                <Btn
                  variant="emerald"
                  disabled={approveTarget?.isFinalStep === true && !approveReturnDate}
                  onClick={() => {
                    if (approveTarget && approveTarget.isFinalStep && nextPending(approveTarget.request)?.role === 'HR') {
                      setHrOpen(true)
                    } else {
                      setSignatureOpen(true)
                    }
                  }}
                >
                  <Check className="w-3.5 h-3.5" /> Grant leave
                </Btn>
              </div>
            </div>

            {/* Last step: sign, then the decision is recorded. Closing this
                dialog returns to the form rather than cancelling the approval. */}
            <ApprovalModal
              open={signatureOpen}
              onClose={() => setSignatureOpen(false)}
              allowOverwrite={true}
              onSignatureComplete={async (path: string, hash: string) => {
                const target = approveTarget
                setSignatureOpen(false)
                if (!target) return
                decide(target.request.id, target.stepOrder, 'approved', approveComment.trim() || undefined, target.isFinalStep ? approveReturnDate : undefined, path, hash, approveIsPaid, { referenceNumber: approveReferenceNumber.trim() || pendingLetter?.referenceNumber || '', approvedDays: (pendingLetter?.approvedDays && pendingLetter.approvedDays > 0) ? pendingLetter.approvedDays : (approvalProposedDays > 0 ? approvalProposedDays : (target.request.days > 0 ? target.request.days : null)), letterBody: approveLetterBody.trim() || pendingLetter?.letterBody || '' })
                resetSignature()
                setApproveTarget(null)
              }}
            />

            {/* HR final processing: official reference, granted-day override
                and the response letter, dispatched with the final approval. */}
            {hrFinal && (
              <HrProcessingModal
                open={hrOpen}
                onClose={() => setHrOpen(false)}
                request={toHrRequestData(approveTarget.request)}
                onDispatch={(letter) => {
                  setPendingLetter(letter)
                  setHrOpen(false)
                  setSignatureOpen(true)
                }}
              />
            )}
          </>
        )}
      </Modal>

      {/* Preview letter modal — uses current unsaved form values */}
      {showPreviewLetter && approveTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="relative max-h-[92vh] w-full max-w-4xl overflow-auto rounded-2xl bg-card p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-lg font-bold text-foreground">Hakiki Barua / Preview Letter (Draft)</h3>
              <button onClick={() => setShowPreviewLetter(false)} className="text-muted-foreground hover:text-foreground">✕</button>
            </div>
            <div className="overflow-x-auto pb-1">
              <LetterView
                request={{
                  id: approveTarget.request.id,
                  ref: approveReferenceNumber || approveTarget.request.ref,
                  employeeId: approveTarget.request.employeeId,
                  leaveTypeId: approveTarget.request.leaveTypeId,
                  policyId: approveTarget.request.policyId,
                  startDate: approveTarget.request.startDate,
                  endDate: approveTarget.request.endDate,
                  days: approveTarget.request.days,
                  approvedDays: parseInt(approveReferenceNumber ? '0' : '0') || approveTarget.request.days,
                  referenceNumber: approveReferenceNumber,
                  letterBody: approveLetterBody,
                  reason: approveTarget.request.reason,
                  status: approveTarget.request.status,
                  createdAt: approveTarget.request.createdAt,
                  documents: approveTarget.request.documents,
                  steps: approveTarget.request.steps,
                  isPaid: approveTarget.request.isPaid,
                  employeeOrg: approveTarget.request.employeeOrg,
                }}
                letter={{
                  referenceNumber: approveReferenceNumber,
                  approvedDays: approvalProposedDays > 0 ? approvalProposedDays : approveTarget.request.days,
                  letterBody: approveLetterBody,
                }}
                approvers={approveTarget.request.steps
                  .filter((s) => Boolean(s.assigneeName))
                  .map((s) => ({ name: s.assigneeName, role: s.roleLabel, roleCode: s.role, id: s.assigneeId }))}
              />
            </div>
            <div className="mt-3 flex justify-between">
              <Btn variant="outline" onClick={() => {
                const page = document.querySelector('.letter-page') as HTMLElement
                if (page) printLetter(page)
              }}>
                <Printer className="h-3.5 w-3.5" /> Chapisha / Print
              </Btn>
              <Btn variant="ghost" onClick={() => setShowPreviewLetter(false)}>Funga / Close Preview</Btn>
            </div>
          </div>
        </div>
      )}

      {/* The employee's application letter is a separate document with its
          own design — never the DPP response letter. */}
      {showApproveRequestLetter && approveTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="relative max-h-[92vh] w-full max-w-4xl overflow-auto rounded-2xl bg-card p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-lg font-bold text-foreground">Barua ya ombi la mfanyakazi</h3>
              <button onClick={() => setShowApproveRequestLetter(false)} className="text-muted-foreground hover:text-foreground">✕</button>
            </div>
            <div className="overflow-x-auto pb-1">
              <RequestLetterView request={approveTarget.request} />
            </div>
          </div>
        </div>
      )}

      {/* Return/Reject require a written reason; the requester sees it. */}
      <Modal
        open={decisionTarget !== null}
        onClose={() => { setDecisionTarget(null); setDecisionReason('') }}
        title={decisionTarget?.decision === 'rejected' ? 'Kataa ombi / Reject request' : 'Rudisha ombi / Return for correction'}
        subtitle={decisionTarget ? `${decisionTarget.request.ref} · ${employees.find((e) => e.id === decisionTarget.request.employeeId)?.name ?? decisionTarget.request.employeeId}` : undefined}
        size="md"
      >
        {decisionTarget && (
          <div className="space-y-4">
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              Sababu hii itaonekana kwa mwombaji. / This reason is shown to the requester.
            </p>
            <TextArea
              label="Sababu / Reason (required)"
              value={decisionReason}
              onChange={(e) => setDecisionReason(e.target.value)}
              rows={4}
              placeholder={decisionTarget.decision === 'rejected' ? 'Eleza kwa nini ombi linakataliwa…' : 'Eleza kinachopaswa kurekebishwa…'}
            />
            <div className="flex items-center gap-2">
              <Btn
                variant={decisionTarget.decision === 'rejected' ? 'danger' : 'outline'}
                disabled={decisionReason.trim().length < 3}
                onClick={submitDecision}
              >
                {decisionTarget.decision === 'rejected' ? <X className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
                {decisionTarget.decision === 'rejected' ? 'Kataa / Reject' : 'Rudisha / Return'}
              </Btn>
              <Btn variant="outline" onClick={() => { setDecisionTarget(null); setDecisionReason('') }}>Cancel</Btn>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

function toApprovalStep(ci: ChainItem, i: number): ApprovalStep {
  return {
    order: i + 1,
    role: ci.role as ApprovalStep['role'],
    roleLabel: ci.role_label,
    assigneeId: ci.assignee_id ?? '',
    assigneeName: ci.assignee_name ?? '',
    via: ci.via,
    slaDays: ci.sla_days,
    dueAt: ci.due_at,
    status: 'pending',
    comments: ci.note ?? undefined,
  }
}

interface CheckItem {
  Icon: typeof Check
  text: string
  toneCls: string
}

function policyChecks(
  form: PartState,
  days: number,
  employees: EmployeeRow[],
  requests: LeaveRequest[],
  policies: ReturnType<typeof useLeave>['policies'],
  leaveTypes: LeaveType[],
  balanceFor: ReturnType<typeof useLeave>['balanceFor'],
): CheckItem[] {
  const policy = policyEffectiveAt(form.leaveTypeId, TODAY, policies)
  const lt = leaveTypes.find((t) => t.id === form.leaveTypeId)
  const emp = employees.find((e) => e.id === form.employeeId)
  const out: CheckItem[] = []

  if (!policy || !lt) {
    out.push({ Icon: X, toneCls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950 dark:text-rose-300 dark:border-rose-900', text: 'Hakuna sera iliyopatikana kwa aina hii ya likizo (No policy found for this leave type).' })
    return out
  }

  // The applicant list loads asynchronously and scoped officers choose from it,
  // so this can run for a frame before an employee resolves. Bail out with a
  // prompt rather than dereferencing `undefined.hireDate`.
  if (!emp) {
    out.push({ Icon: X, toneCls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950 dark:text-rose-300 dark:border-rose-900', text: 'Chagua mwombaji ili ukaguliwe dhidi ya sera (Choose an applicant to run the policy checks).' })
    return out
  }

  const bal = balanceFor(form.employeeId, form.leaveTypeId)
  const tenure = tenureMonths(emp.hireDate)

  if (tenure < policy.minTenureMonths) {
    out.push({ Icon: X, toneCls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950 dark:text-rose-300 dark:border-rose-900', text: `Kipindi cha chini cha utumishi cha miezi ${policy.minTenureMonths} hakijatimizwa (una miezi ${tenure}) (Minimum tenure not met).` })
  } else {
    out.push({ Icon: Check, toneCls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-900', text: 'Sharti la utumishi limetimizwa (Tenure requirement satisfied).' })
  }

  if (days > policy.maxDaysPerRequest) {
    out.push({ Icon: X, toneCls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950 dark:text-rose-300 dark:border-rose-900', text: `Siku ${days} zinazidi kiwango cha juu cha siku ${policy.maxDaysPerRequest} kwa ombi moja (Exceeds maximum days per request).` })
  } else if (bal.accrued > 0 && days > bal.remaining) {
    out.push({ Icon: X, toneCls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-900', text: `Salio la siku ${bal.remaining} ni chini ya siku ${days} zilizoombwa (Insufficient leave balance).` })
  } else {
    out.push({ Icon: Check, toneCls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-900', text: `Ndani ya salio: zimebaki siku ${bal.remaining} kati ya ${bal.accrued} (Within balance).` })
  }

  const notice = Math.max(0, Math.round((new Date(form.startDate).getTime() - new Date(TODAY).getTime()) / 86400000))
  if (notice < policy.minNoticeDays) {
    out.push({ Icon: AlertTriangle, toneCls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-900', text: `${lt.name} inahitaji taarifa ya siku ${policy.minNoticeDays}; unawasilisha siku ${notice} (Minimum notice period not met).` })
  } else {
    out.push({ Icon: Check, toneCls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-900', text: `Taarifa ya siku ${notice} inakidhi kiwango cha chini cha siku ${policy.minNoticeDays} (Notice period satisfied).` })
  }

  if (policy.requiresDocuments) {
    out.push({ Icon: Paperclip, toneCls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-900', text: `Nyaraka zinazohitajika: ${policy.requiredDocs.join(', ')}.` })
  } else {
    out.push({ Icon: Check, toneCls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-900', text: 'Hakuna nyaraka zinazohitajika kwa aina hii ya likizo (No documents required).' })
  }

  const overlap = form.endDate
    ? requests.find(
        (r) =>
          r.employeeId === form.employeeId &&
          (r.status === 'approved' || r.status === 'under_review') &&
          r.startDate <= form.endDate &&
          r.endDate >= form.startDate,
      )
    : requests.find(
        (r) =>
          r.employeeId === form.employeeId &&
          (r.status === 'approved' || r.status === 'under_review') &&
          r.endDate >= form.startDate,
      )
  if (overlap) {
    out.push({ Icon: X, toneCls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950 dark:text-rose-300 dark:border-rose-900', text: `Tarehe zinagongana na ombi la ${leaveTypes.find((t) => t.id === overlap.leaveTypeId)?.short ?? overlap.leaveTypeId} (${fmtShort(overlap.startDate)} → ${fmtShort(overlap.endDate)}) (Overlapping leave exists).` })
  } else {
    out.push({ Icon: Check, toneCls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-900', text: 'Hakuna mgongano na maombi yaliyoidhinishwa au yanayokaguliwa (No overlap).' })
  }

  out.push({ Icon: Info, toneCls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950 dark:text-sky-300 dark:border-sky-900', text: policy.notes })

  if (form.emergency) {
    out.push({
      Icon: Siren,
      toneCls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-900',
      text: form.emergencyReason?.trim()
        ? `Ubaguzi wa dharura: uidhinishaji utatuma SMS isiyo na taarifa nyeti. Sababu imerekodiwa: ${form.emergencyReason.trim()}.`
        : 'Ubaguzi wa dharura: mwidhinishaji lazima arekodi sababu ya dharura kabla ya kuwasilisha (An approver must record the emergency reason).',
    })
  }

  return out
}
