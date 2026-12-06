'use client'

import { LetterView } from '@/components/leave/views/letter-view'
import { RequestLetterView } from '@/components/leave/views/request-letter-view'
import type { ArchivedLetter } from '@/lib/leave-api'
import type { ApprovalStep, LeaveRequest, Status } from '@/lib/leave'

function toRequest(saved: ArchivedLetter): LeaveRequest {
  const r = saved.request
  const org = saved.employee_org
  return {
    id: String(r.id),
    ref: r.ref,
    referenceNumber: r.reference_number ?? undefined,
    employeeId: r.employee_id ?? '',
    employeeOrg: {
      name: org.name ?? undefined,
      title: org.title ?? undefined,
      department: org.department ?? undefined,
      division: org.division ?? undefined,
      unit: org.unit ?? undefined,
      zone: org.zone ?? undefined,
    },
    leaveTypeId: r.leave_type_id,
    leaveReasonName: r.leave_reason_name ?? undefined,
    destinationCountry: r.destination_country ?? undefined,
    policyId: '',
    startDate: r.start_date ?? '',
    endDate: r.end_date ?? '',
    days: r.days ?? 0,
    approvedDays: r.approved_days ?? undefined,
    requestBody: r.request_body ?? undefined,
    letterBody: r.letter_body ?? undefined,
    letterIssuedAt: r.letter_issued_at ?? undefined,
    isPaid: r.is_paid ?? undefined,
    reason: r.reason ?? '',
    status: r.status as Status,
    createdAt: r.created_at ?? '',
    submittedAt: r.submitted_at ?? undefined,
    decidedAt: r.decided_at ?? undefined,
    documents: [],
    steps: saved.assignments.map((a, i) => ({
      order: i + 1,
      role: a.role as ApprovalStep['role'],
      roleLabel: a.role_label,
      assigneeId: a.assignee_id ?? '',
      assigneeName: a.assignee_name ?? '',
      assigneeTitle: a.assignee_title ?? undefined,
      via: 'standing',
      slaDays: 0,
      dueAt: '',
      status: a.status === 'done' ? 'approved' : a.status === 'skipped' ? 'skipped' : 'pending',
      decision: a.decision,
      actedAt: a.decided_at ?? undefined,
    })),
  }
}

/** Renders a letter from the document history. */
export function ArchivedLetterView({ saved }: { saved: ArchivedLetter }) {
  const request = toRequest(saved)
  const leaveName = saved.leave_type.swahili || saved.leave_type.name || request.leaveTypeId

  return saved.kind === 'response' ? (
    <LetterView request={request} signatures={saved.signatures} archived={{ nakala: saved.nakala, leaveName }} />
  ) : (
    <RequestLetterView request={request} signatures={saved.signatures} archived={{ leaveName }} />
  )
}
