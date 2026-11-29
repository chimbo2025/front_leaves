'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  Plus,
  ShieldCheck,
  Eye,
  Play,
  History,
  Power,
  ArrowRight,
  Handshake,
  Hourglass,
  UserRoundPlus,
  ScrollText,
  Route,
  Check,
  X,
  CalendarClock,
  MapPin,
  Search,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  TODAY,
  addDays,
  fmtShort,
  getEmployee,
  roleLabels,
  delegationPhase,
  type ApproverRole,
  type Delegation,
  type DelegationPhase,
} from '@/lib/leave'
import { useLeave } from '@/components/leave/leave-context'
import {
  SectionHeading,
  Panel,
  Avatar,
  EmptyState,
  Modal,
  TableToolbar,
  RowMenu,
  ConfirmModal,
  SelectInput,
  TextInput,
  TextArea,
  StatCard,
  Btn,
  Pagination,
  usePaged,
  Tabs,
  type RowMenuItem,
} from '@/components/leave/shared'

const APPROVER_ROLE_CODES: ApproverRole[] = ['SUPERVISOR', 'DEPT_HEAD', 'ZONAL_HEAD', 'HR', 'FINAL_AUTHORITY']

const PHASE_META: Record<DelegationPhase, { label: string; className: string }> = {
  pending: { label: 'Inasubiri idhini', className: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-900' },
  rejected: { label: 'Imekataliwa', className: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950 dark:text-rose-300 dark:border-rose-900' },
  revoked: { label: 'Imeondolewa', className: 'bg-zinc-100 text-zinc-500 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700' },
  start: { label: 'Start (hajaingia)', className: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950 dark:text-sky-300 dark:border-sky-900' },
  started: { label: 'Started', className: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-900' },
  ongoing: { label: 'Ongoing', className: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-900' },
  ended: { label: 'Ended', className: 'bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700' },
}

function PhasePill({ phase }: { phase: DelegationPhase }) {
  const meta = PHASE_META[phase]
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold', meta.className)}>
      {meta.label}
    </span>
  )
}

function DetailCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-secondary/50 p-3.5">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="text-[13px] font-semibold text-foreground mt-1 break-words">{value}</p>
    </div>
  )
}

export function DelegationsView() {
  const {
    delegations,
    createDelegation,
    approveDelegation,
    rejectDelegation,
    setDelegationActive,
    employees,
    can,
    allDepts,
    allZones,
    roleNames,
    employeeId,
    rolesOf,
    deptHeads,
    zoneHeads,
  } = useLeave()

  const myRoles = rolesOf(employeeId)
  const isReviewer = can('delegations', 'update') || myRoles.includes('FINAL_AUTHORITY')
  const me = employees.find((e) => e.id === employeeId)
  const canCreateDelegation = can('delegations', 'create') || (me?.roleIds?.length ?? 0) > 0
  const canUpdateDelegation = can('delegations', 'update')

  const roleName = (id: string) => roleNames[id] ?? roleLabels[id as ApproverRole] ?? id

  // Employees who actually hold responsibility: any role grant, a department
  // head seat or a zone head seat. This is the "Delegator (granting authority)"
  // list — deliberately broader than the three legacy approver roles.
  const headIds = useMemo(() => {
    const ids = new Set<string>()
    for (const head of Object.values(deptHeads)) if (head?.employee_id) ids.add(head.employee_id)
    for (const head of Object.values(zoneHeads)) if (head?.employee_id) ids.add(head.employee_id)
    return ids
  }, [deptHeads, zoneHeads])

  const authorityHolders = useMemo(
    () =>
      employees.filter(
        (e) => e.active !== false && ((e.roleIds?.length ?? 0) > 0 || headIds.has(e.id) || APPROVER_ROLE_CODES.some((r) => e.roleIds?.includes(r))),
      ),
    [employees, headIds],
  )

  const departmentOptions = useMemo(
    () => allDepts.filter((d) => d.isActive !== false && d.unitType !== 'division' && d.unitType !== 'unit' && d.unitType !== 'independent_unit'),
    [allDepts],
  )
  const divisionOptions = useMemo(
    () => allDepts.filter((d) => d.isActive !== false && d.unitType === 'division'),
    [allDepts],
  )
  const unitOptions = useMemo(
    () => allDepts.filter((d) => d.isActive !== false && (d.unitType === 'unit' || d.unitType === 'independent_unit')),
    [allDepts],
  )

  const [tab, setTab] = useState('register')
  const [open, setOpen] = useState(false)
  const [delegatorId, setDelegatorId] = useState('')
  const [delegateId, setDelegateId] = useState('')
  const [roleId, setRoleId] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [divisionId, setDivisionId] = useState('')
  const [unitId, setUnitId] = useState('')
  const [zoneId, setZoneId] = useState('')
  const [start, setStart] = useState(TODAY)
  const [end, setEnd] = useState(addDays(TODAY, 30))
  const [reviewNote, setReviewNote] = useState('')

  // Delegate search + filters.
  const [delegateSearch, setDelegateSearch] = useState('')
  const [filterDepartment, setFilterDepartment] = useState('all')
  const [filterZone, setFilterZone] = useState('all')
  const [filterDivision, setFilterDivision] = useState('all')
  const [filterUnit, setFilterUnit] = useState('all')
  const [filterRole, setFilterRole] = useState('all')

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [detail, setDetail] = useState<Delegation | null>(null)
  const [revokeTarget, setRevokeTarget] = useState<Delegation | null>(null)
  const [approveTarget, setApproveTarget] = useState<Delegation | null>(null)
  const [approveDelegateId, setApproveDelegateId] = useState('')
  const [approveStart, setApproveStart] = useState(TODAY)
  const [approveEnd, setApproveEnd] = useState(addDays(TODAY, 30))
  const [approveDepartment, setApproveDepartment] = useState('')
  const [approveDivision, setApproveDivision] = useState('')
  const [approveUnit, setApproveUnit] = useState('')
  const [approveZone, setApproveZone] = useState('')
  const [approveNote, setApproveNote] = useState('')
  const [rejectTarget, setRejectTarget] = useState<Delegation | null>(null)

  // Default the delegator to the signed-in holder, otherwise the first holder.
  useEffect(() => {
    if (!open) return
    const mine = authorityHolders.find((e) => e.id === employeeId)
    setDelegatorId((current) => (current && authorityHolders.some((h) => h.id === current) ? current : mine?.id ?? authorityHolders[0]?.id ?? ''))
  }, [open, authorityHolders, employeeId])

  const delegator = employees.find((e) => e.id === delegatorId)
  const delegatorRoles = delegator?.roleIds ?? []

  // Keep the authority role in sync with the selected delegator.
  useEffect(() => {
    if (!open) return
    setRoleId((current) => (current && delegatorRoles.includes(current) ? current : delegatorRoles[0] ?? ''))
  }, [open, delegatorId, delegatorRoles])

  // Never leave the delegate pointing at the delegator themselves.
  useEffect(() => {
    if (delegatorId && delegateId === delegatorId) setDelegateId('')
  }, [delegatorId, delegateId])

  const filteredDelegates = useMemo(() => {
    const q = delegateSearch.trim().toLowerCase()
    return employees.filter((e) => {
      if (e.active === false) return false
      if (e.id === delegatorId) return false
      if (filterDepartment !== 'all' && e.departmentId !== filterDepartment) return false
      if (filterZone !== 'all' && e.zoneId !== filterZone) return false
      if (filterDivision !== 'all' && e.divisionId !== filterDivision) return false
      if (filterUnit !== 'all' && e.unitId !== filterUnit) return false
      if (filterRole !== 'all' && !(e.roleIds ?? []).includes(filterRole)) return false
      if (!q) return true
      return e.name.toLowerCase().includes(q) || (e.title ?? '').toLowerCase().includes(q)
    })
  }, [employees, delegatorId, delegateSearch, filterDepartment, filterZone, filterDivision, filterUnit, filterRole])

  const delegateOptions = useMemo(() => {
    const selected = employees.find((e) => e.id === delegateId)
    if (selected && !filteredDelegates.some((e) => e.id === selected.id)) return [selected, ...filteredDelegates]
    return filteredDelegates
  }, [employees, delegateId, filteredDelegates])

  const roleFilterOptions = useMemo(() => {
    const ids = new Set<string>()
    for (const e of employees) for (const r of e.roleIds ?? []) ids.add(r)
    return Array.from(ids).sort((a, b) => roleName(a).localeCompare(roleName(b)))
  }, [employees, roleNames])

  const pending = delegations.filter((d) => d.status === 'pending')
  const activeCount = delegations.filter((d) => delegationPhase(d) === 'ongoing' || delegationPhase(d) === 'started').length
  const endedCount = delegations.filter((d) => delegationPhase(d) === 'ended').length
  const expiring = delegations.filter((d) => {
    const phase = delegationPhase(d)
    return (phase === 'ongoing' || phase === 'started') && d.endDate <= addDays(TODAY, 14)
  }).length

  const submit = async () => {
    if (!delegatorId || !delegateId || delegatorId === delegateId || !roleId) return
    const ok = await createDelegation({
      delegatorId,
      delegateId,
      scope: roleId,
      startDate: start,
      endDate: end,
      departmentId: departmentId || null,
      divisionId: divisionId || null,
      unitId: unitId || null,
      zoneId: zoneId || null,
      reviewNote: reviewNote.trim() || null,
    })
    if (ok) {
      setOpen(false)
      setDelegateId('')
      setReviewNote('')
      setDelegateSearch('')
      setFilterDepartment('all')
      setFilterZone('all')
      setFilterDivision('all')
      setFilterUnit('all')
      setFilterRole('all')
    }
  }

  const openApprove = (d: Delegation) => {
    setApproveTarget(d)
    setApproveDelegateId(d.delegateId)
    setApproveStart(d.startDate)
    setApproveEnd(d.endDate)
    setApproveDepartment(d.departmentId ?? '')
    setApproveDivision(d.divisionId ?? '')
    setApproveUnit(d.unitId ?? '')
    setApproveZone(d.zoneId ?? '')
    setApproveNote(d.reviewNote ?? '')
  }

  const submitApprove = async () => {
    if (!approveTarget) return
    const ok = await approveDelegation(approveTarget.id, {
      delegateId: approveDelegateId || undefined,
      startDate: approveStart,
      endDate: approveEnd,
      departmentId: approveDepartment || null,
      divisionId: approveDivision || null,
      unitId: approveUnit || null,
      zoneId: approveZone || null,
      reviewNote: approveNote.trim() || null,
    })
    if (ok) setApproveTarget(null)
  }

  const visible = delegations
    .filter((d) => {
      const phase = delegationPhase(d)
      if (statusFilter !== 'all' && phase !== statusFilter) return false
      const q = search.trim().toLowerCase()
      if (!q) return true
      const scope = [d.departmentId, d.divisionId, d.unitId, d.zoneId]
        .map((id) => allDepts.find((x) => x.id === id)?.name ?? allZones.find((x) => x.id === id)?.name ?? '')
        .join(' ')
      return (
        getEmployee(d.delegatorId)?.name?.toLowerCase().includes(q) ||
        getEmployee(d.delegateId)?.name?.toLowerCase().includes(q) ||
        roleName(d.roleId ?? d.scope).toLowerCase().includes(q) ||
        scope.toLowerCase().includes(q)
      )
    })
    .sort((a, b) => {
      const rank = (d: Delegation) => {
        const phase = delegationPhase(d)
        if (phase === 'pending') return 0
        if (phase === 'ongoing' || phase === 'started' || phase === 'start') return 1
        if (phase === 'ended') return 2
        return 3
      }
      return rank(a) - rank(b)
    })
  const paged = usePaged(visible, 8)

  const scopeLabel = (d: Delegation): string => {
    const parts = [
      d.departmentId ? allDepts.find((x) => x.id === d.departmentId)?.name : '',
      d.divisionId ? allDepts.find((x) => x.id === d.divisionId)?.name : '',
      d.unitId ? allDepts.find((x) => x.id === d.unitId)?.name : '',
      d.zoneId ? allZones.find((x) => x.id === d.zoneId)?.name : '',
    ].filter(Boolean)
    return parts.length ? parts.join(' · ') : 'Wote (mamlaka yote)'
  }

  const buildMenu = (d: Delegation): RowMenuItem[] => {
    const phase = delegationPhase(d)
    const items: RowMenuItem[] = [{ icon: Eye, label: 'View details', onClick: () => setDetail(d) }]
    if (phase === 'pending' && isReviewer) {
      items.push({ icon: Check, label: 'Approve request', onClick: () => openApprove(d) })
      items.push({ icon: X, label: 'Reject request', tone: 'danger', onClick: () => setRejectTarget(d) })
    }
    if ((d.active && canUpdateDelegation) || (!d.active && canCreateDelegation)) {
      items.push({
        icon: d.active ? Power : Play,
        label: d.active ? 'Deactivate / revoke' : 'Reactivate',
        tone: (d.active ? 'danger' : 'default') as 'danger' | 'default',
        onClick: () => (d.active ? setRevokeTarget(d) : setDelegationActive(d.id, true)),
      })
    }
    return items
  }

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <SectionHeading
        title="Delegations"
        subtitle="An authority holder can hand over responsibility for a bounded period. Employees with responsibility request a delegation; final authority approves it and may change the handover."
        actions={
          canCreateDelegation ? (
            <Btn onClick={() => setOpen(true)}>
              <Plus className="w-4 h-4" /> Create delegation
            </Btn>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard icon={Handshake} label="Active delegations" value={activeCount} hint="Authority currently delegated" tone="teal" />
        <StatCard icon={Hourglass} label="Awaiting approval" value={pending.length} hint="Requests with final authority" tone="amber" />
        <StatCard icon={CalendarClock} label="Expiring soon" value={expiring} hint="Within the next 14 days" tone="rose" />
        <StatCard icon={UserRoundPlus} label="Ended" value={endedCount} hint="Responsibility returned to the delegator" tone="emerald" />
      </div>

      <Tabs
        tabs={[
          { value: 'register', label: 'Delegation register', icon: ScrollText, badge: visible.length },
          ...(isReviewer ? [{ value: 'pending', label: 'Pending approval', icon: Hourglass, badge: pending.length }] : []),
          { value: 'how', label: 'How delegation resolves', icon: Route },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'register' && (
        <Panel
          title={`Delegation register (${visible.length})`}
          subtitle="Status follows the dates: start → started → ongoing → ended. When the window closes, responsibility returns to the delegator automatically."
        >
          <TableToolbar
            search={search}
            onSearch={setSearch}
            placeholder="Search names, authority or scope…"
            count={visible.length}
            filters={[
              {
                label: 'Status',
                value: statusFilter,
                onChange: setStatusFilter,
                options: [
                  { value: 'all', label: 'All statuses' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'start', label: 'Start' },
                  { value: 'started', label: 'Started' },
                  { value: 'ongoing', label: 'Ongoing' },
                  { value: 'ended', label: 'Ended' },
                  { value: 'revoked', label: 'Revoked' },
                  { value: 'rejected', label: 'Rejected' },
                ],
              },
            ]}
          />
          {paged.items.length === 0 ? (
            <EmptyState title="No delegations found" hint="Adjust the search or filters, or create a delegation." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="py-3 px-5 font-semibold">Transfer</th>
                    <th className="py-3 px-3 font-semibold">Authority / scope</th>
                    <th className="py-3 px-3 font-semibold">Period</th>
                    <th className="py-3 px-3 font-semibold hidden md:table-cell">Authorized by</th>
                    <th className="py-3 px-3 font-semibold">Status</th>
                    <th className="py-3 px-3 font-semibold text-right">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paged.items.map((d) => {
                    const phase = delegationPhase(d)
                    return (
                      <tr key={d.id} className={cn('text-[13px] align-middle group', phase !== 'ongoing' && phase !== 'started' && 'opacity-80')}>
                        <td className="py-3 px-5">
                          <div className="flex items-center gap-2">
                            <Avatar id={d.delegatorId} size="sm" />
                            <span className="font-semibold text-foreground whitespace-nowrap">{getEmployee(d.delegatorId)?.name ?? d.delegatorId}</span>
                            <ArrowRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            <Avatar id={d.delegateId} size="sm" />
                            <span className="font-semibold text-foreground whitespace-nowrap">{getEmployee(d.delegateId)?.name ?? d.delegateId}</span>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="text-[12px] font-medium text-foreground">{roleName(d.roleId ?? d.scope)}</div>
                          <div className="mt-0.5 flex items-center gap-1 text-[10.5px] text-muted-foreground">
                            <MapPin className="w-2.5 h-2.5" /> {scopeLabel(d)}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-muted-foreground whitespace-nowrap">{fmtShort(d.startDate)} → {fmtShort(d.endDate)}</td>
                        <td className="py-3 px-3 text-muted-foreground hidden md:table-cell">
                          {d.reviewedBy ? getEmployee(d.reviewedBy)?.name ?? d.reviewedBy : d.authorizedBy ? getEmployee(d.authorizedBy)?.name ?? d.authorizedBy : '—'}
                        </td>
                        <td className="py-3 px-3"><PhasePill phase={phase} /></td>
                        <td className="py-3 px-3 text-right">
                          <RowMenu items={buildMenu(d)} label="Manage" />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pagination page={paged.page} pageSize={paged.size} total={paged.total} onPage={paged.setPage} onPageSize={paged.setSize} />
        </Panel>
      )}

      {tab === 'pending' && isReviewer && (
        <Panel
          title={`Pending delegation requests (${pending.length})`}
          subtitle="Employees propose who should take over. As final authority you may accept, change the delegate or reject."
        >
          {pending.length === 0 ? (
            <EmptyState title="No pending requests" hint="New delegation requests from authority holders will appear here." />
          ) : (
            <div className="divide-y divide-border">
              {pending.map((d) => (
                <div key={d.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[13px]">
                      <Avatar id={d.delegatorId} size="sm" />
                      <span className="font-semibold text-foreground">{getEmployee(d.delegatorId)?.name ?? d.delegatorId}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                      <Avatar id={d.delegateId} size="sm" />
                      <span className="font-semibold text-foreground">{getEmployee(d.delegateId)?.name ?? d.delegateId}</span>
                    </div>
                    <p className="mt-1 text-[11.5px] text-muted-foreground">
                      {roleName(d.roleId ?? d.scope)} · {scopeLabel(d)} · {fmtShort(d.startDate)} → {fmtShort(d.endDate)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Btn variant="outline" onClick={() => openApprove(d)}>
                      <Check className="w-3.5 h-3.5" /> Approve / change
                    </Btn>
                    <Btn variant="ghost" onClick={() => setRejectTarget(d)}>
                      <X className="w-3.5 h-3.5" /> Reject
                    </Btn>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}

      {tab === 'how' && (
        <Panel title="How delegation resolves" subtitle="Checked at every step assignment, not only at submission">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-xl border border-border p-3">
              <p className="text-[13px] font-semibold text-foreground mb-1">1. Approved delegation</p>
              <p className="text-[11px] text-muted-foreground leading-relaxed">If the standing holder has an approved delegation inside its date window and organisation scope, the delegate is assigned first.</p>
            </div>
            <div className="rounded-xl border border-border p-3">
              <p className="text-[13px] font-semibold text-foreground mb-1">2. Standing line</p>
              <p className="text-[11px] text-muted-foreground leading-relaxed">Otherwise the supervisor, department head or zonal head is resolved from the org structure. The requester is never assigned to themselves — the step moves to the next approver.</p>
            </div>
            <div className="rounded-xl border border-border p-3">
              <p className="text-[13px] font-semibold text-foreground mb-1">3. Ends on the end date</p>
              <p className="text-[11px] text-muted-foreground leading-relaxed">When the delegation window closes, the resolver stops routing to the delegate and responsibility returns to the original holder. The audit trail is preserved.</p>
            </div>
          </div>
        </Panel>
      )}

      {/* ── Create ─────────────────────────────────────────────────────── */}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Create a delegation"
        subtitle="Authority holders delegate a bounded responsibility. Final authority approves requests from other employees."
        size="lg"
        footer={
          <Btn onClick={submit} disabled={!delegatorId || !delegateId || delegatorId === delegateId || !roleId || end < start}>
            <Plus className="w-3.5 h-3.5" /> {isReviewer ? 'Create delegation' : 'Send for approval'}
          </Btn>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SelectInput label="Delegator (granting authority)" hint="Only current authority holders are shown" value={delegatorId} onChange={(e) => setDelegatorId(e.target.value)}>
              <option value="">— Chagua mtoaji mamlaka —</option>
              {authorityHolders.map((e) => (
                <option key={e.id} value={e.id}>{e.name} — {e.title}</option>
              ))}
            </SelectInput>

            <SelectInput
              label="Authority (role being delegated)"
              hint={delegatorRoles.length ? 'Roles the delegator currently holds' : 'This employee holds no delegatable role'}
              value={roleId}
              onChange={(e) => setRoleId(e.target.value)}
              disabled={delegatorRoles.length === 0}
            >
              <option value="">— Chagua mamlaka —</option>
              {delegatorRoles.map((id) => (
                <option key={id} value={id}>{roleName(id)}</option>
              ))}
            </SelectInput>
          </div>

          {/* Delegate search + filters */}
          <div className="rounded-xl border border-border p-3 space-y-3">
            <div className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-muted-foreground" />
              <input
                value={delegateSearch}
                onChange={(e) => setDelegateSearch(e.target.value)}
                placeholder="Search all employees by name or position…"
                className="h-9 flex-1 rounded-lg border border-input bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/40"
              />
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
              <SelectInput value={filterDepartment} onChange={(e) => setFilterDepartment(e.target.value)} aria-label="Filter department">
                <option value="all">Department</option>
                {departmentOptions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </SelectInput>
              <SelectInput value={filterZone} onChange={(e) => setFilterZone(e.target.value)} aria-label="Filter zone">
                <option value="all">Zone</option>
                {allZones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
              </SelectInput>
              <SelectInput value={filterDivision} onChange={(e) => setFilterDivision(e.target.value)} aria-label="Filter division">
                <option value="all">Division</option>
                {divisionOptions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </SelectInput>
              <SelectInput value={filterUnit} onChange={(e) => setFilterUnit(e.target.value)} aria-label="Filter unit">
                <option value="all">Unit</option>
                {unitOptions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </SelectInput>
              <SelectInput value={filterRole} onChange={(e) => setFilterRole(e.target.value)} aria-label="Filter role">
                <option value="all">Role</option>
                {roleFilterOptions.map((id) => <option key={id} value={id}>{roleName(id)}</option>)}
              </SelectInput>
            </div>

            <SelectInput label="Delegate (receives authority)" hint={`${filteredDelegates.length} employees match the filters`} value={delegateId} onChange={(e) => setDelegateId(e.target.value)}>
              <option value="">— Chagua mwakilishi —</option>
              {delegateOptions.map((e) => (
                <option key={e.id} value={e.id}>{e.name} — {e.title}</option>
              ))}
            </SelectInput>
          </div>

          {/* Organisation scope */}
          <div className="rounded-xl border border-border p-3 space-y-3">
            <p className="text-[12px] font-semibold text-foreground">Scope — where this authority applies</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <SelectInput label="Department" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                <option value="">Zote / All departments</option>
                {departmentOptions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </SelectInput>
              <SelectInput label="Zone" value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
                <option value="">Zote / All zones</option>
                {allZones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
              </SelectInput>
              <SelectInput label="Division" value={divisionId} onChange={(e) => setDivisionId(e.target.value)}>
                <option value="">Zote / All divisions</option>
                {divisionOptions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </SelectInput>
              <SelectInput label="Unit" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                <option value="">Zote / All units</option>
                {unitOptions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </SelectInput>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <TextInput label="From" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            <TextInput label="To" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>

          <TextArea
            label="Note (optional)"
            value={reviewNote}
            onChange={(e) => setReviewNote(e.target.value)}
            placeholder="Maelezo ya ziada kwa mamlaka ya mwisho…"
            rows={2}
          />

          {!isReviewer && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
              Ombi hili litatumwa kwa Mamlaka ya Mwisho (DPP / Naibu DPP) kwa idhini kabla ya kuanza kutumika.
            </p>
          )}
        </div>
      </Modal>

      {/* ── Approve / change handover ─────────────────────────────────── */}
      <Modal
        open={approveTarget !== null}
        onClose={() => setApproveTarget(null)}
        title="Approve delegation request"
        subtitle={approveTarget ? `${getEmployee(approveTarget.delegatorId)?.name ?? approveTarget.delegatorId} → ${getEmployee(approveDelegateId)?.name ?? approveDelegateId}` : ''}
        size="md"
        footer={
          <Btn onClick={submitApprove} disabled={!approveDelegateId || approveDelegateId === approveTarget?.delegatorId || approveEnd < approveStart}>
            <Check className="w-3.5 h-3.5" /> Approve delegation
          </Btn>
        }
      >
        {approveTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-secondary/40 p-3 text-[12px]">
              <p><span className="text-muted-foreground">Delegator:</span> <span className="font-semibold text-foreground">{getEmployee(approveTarget.delegatorId)?.name ?? approveTarget.delegatorId}</span></p>
              <p className="mt-1"><span className="text-muted-foreground">Authority:</span> <span className="font-semibold text-foreground">{roleName(approveTarget.roleId ?? approveTarget.scope)}</span></p>
              <p className="mt-1"><span className="text-muted-foreground">Requested:</span> {fmtShort(approveTarget.startDate)} → {fmtShort(approveTarget.endDate)}</p>
            </div>

            <SelectInput label="Delegate (you may change the handover)" value={approveDelegateId} onChange={(e) => setApproveDelegateId(e.target.value)}>
              <option value="">— Chagua mwakilishi —</option>
              {employees
                .filter((e) => e.active !== false && e.id !== approveTarget.delegatorId)
                .map((e) => <option key={e.id} value={e.id}>{e.name} — {e.title}</option>)}
            </SelectInput>

            <div className="grid grid-cols-2 gap-3">
              <TextInput label="From" type="date" value={approveStart} onChange={(e) => setApproveStart(e.target.value)} />
              <TextInput label="To" type="date" value={approveEnd} onChange={(e) => setApproveEnd(e.target.value)} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SelectInput label="Department" value={approveDepartment} onChange={(e) => setApproveDepartment(e.target.value)}>
                <option value="">All departments</option>
                {departmentOptions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </SelectInput>
              <SelectInput label="Zone" value={approveZone} onChange={(e) => setApproveZone(e.target.value)}>
                <option value="">All zones</option>
                {allZones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
              </SelectInput>
              <SelectInput label="Division" value={approveDivision} onChange={(e) => setApproveDivision(e.target.value)}>
                <option value="">All divisions</option>
                {divisionOptions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </SelectInput>
              <SelectInput label="Unit" value={approveUnit} onChange={(e) => setApproveUnit(e.target.value)}>
                <option value="">All units</option>
                {unitOptions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </SelectInput>
            </div>

            <TextArea label="Review note (optional)" value={approveNote} onChange={(e) => setApproveNote(e.target.value)} rows={2} placeholder="Maelezo ya idhini…" />
          </div>
        )}
      </Modal>

      {/* ── Detail ─────────────────────────────────────────────────────── */}
      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title="Delegation details"
        subtitle={detail ? `${getEmployee(detail.delegatorId)?.name ?? detail.delegatorId} → ${getEmployee(detail.delegateId)?.name ?? detail.delegateId}` : ''}
        size="md"
      >
        {detail && (
          <div className="grid grid-cols-2 gap-3">
            <DetailCell label="Delegator" value={getEmployee(detail.delegatorId)?.name ?? detail.delegatorId} />
            <DetailCell label="Delegate" value={getEmployee(detail.delegateId)?.name ?? detail.delegateId} />
            <DetailCell label="Authority" value={roleName(detail.roleId ?? detail.scope)} />
            <DetailCell label="Scope" value={scopeLabel(detail)} />
            <DetailCell label="From" value={fmtShort(detail.startDate)} />
            <DetailCell label="To" value={fmtShort(detail.endDate)} />
            <DetailCell label="Requested by" value={detail.requestedBy ? getEmployee(detail.requestedBy)?.name ?? detail.requestedBy : '—'} />
            <DetailCell label="Authorized by" value={detail.reviewedBy ? getEmployee(detail.reviewedBy)?.name ?? detail.reviewedBy : detail.authorizedBy ? getEmployee(detail.authorizedBy)?.name ?? detail.authorizedBy : '—'} />
            <DetailCell label="Status" value={PHASE_META[delegationPhase(detail)].label} />
            <DetailCell label="Review note" value={detail.reviewNote?.trim() || '—'} />
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={revokeTarget !== null}
        onClose={() => setRevokeTarget(null)}
        title="Revoke delegation?"
        confirmLabel="Revoke"
        message={
          <p>
            Authority delegated by <span className="font-semibold text-foreground">{revokeTarget ? getEmployee(revokeTarget.delegatorId)?.name ?? revokeTarget.delegatorId : ''}</span> to{' '}
            <span className="font-semibold text-foreground">{revokeTarget ? getEmployee(revokeTarget.delegateId)?.name ?? revokeTarget.delegateId : ''}</span> will be restored to the
            original holder. The revocation is written to the audit trail.
          </p>
        }
        onConfirm={() => {
          if (revokeTarget) setDelegationActive(revokeTarget.id, false)
        }}
      />

      <ConfirmModal
        open={rejectTarget !== null}
        onClose={() => setRejectTarget(null)}
        title="Reject delegation request?"
        confirmLabel="Reject"
        message={
          <p>
            The request from <span className="font-semibold text-foreground">{rejectTarget ? getEmployee(rejectTarget.delegatorId)?.name ?? rejectTarget.delegatorId : ''}</span> will be rejected and no
            authority will be handed over.
          </p>
        }
        onConfirm={() => {
          if (rejectTarget) void rejectDelegation(rejectTarget.id)
          setRejectTarget(null)
        }}
      />
    </div>
  )
}

export default DelegationsView
