'use client'

import * as React from 'react'
import { useLeave } from '@/components/leave/leave-context'
import {
  getDept,
  getEmployee,
  getLeaveTypeSafe,
  getZone,
  type Approver,
  type ApprovalStep,
  type LeaveRequest,
  type LetterData,
} from '@/lib/leave'
import type { ChainItem, SignatureSeal } from '@/lib/leave-api'

const INK = '#14202B'
const MUTED = '#4A5A66'
const RULE = '#1B2A36'
const ACCENT = '#0F5C54'
const LETTER_FONT = 'Georgia, "Times New Roman", Times, serif'

function formatSwDate(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value.length <= 10 ? `${value}T00:00:00` : value.replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return '—'
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`
}

/** Drop the period/return/paid/closing lines that older letter bodies carried. */
function cleanLetterBody(text: string): string {
  const drop = /^(kipindi cha likizo|tarehe ya kurudi kazini|idadi ya siku zilizoidhinishwa|likizo hii italipwa|likizo hii hailipwi|inalipwa \(paid\)|ahsante)/i
  return text
    .split(/\r?\n/)
    .filter((line) => !drop.test(line.trim()))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function letterSteps(request: LeaveRequest, chain: ChainItem[]): ApprovalStep[] {
  if (request.steps.length > 0) return request.steps
  return chain.map((c, i) => ({
    order: i + 1,
    role: c.role as ApprovalStep['role'],
    roleLabel: c.role_label,
    assigneeId: c.assignee_id ?? '',
    assigneeName: c.assignee_name ?? '—',
    via: c.via,
    slaDays: c.sla_days,
    dueAt: c.due_at,
    status: 'pending' as ApprovalStep['status'],
    decision: null,
  }))
}

function dedupeApprovers(rows: Approver[]): Approver[] {
  const seen = new Set<string>()
  return rows.filter((row) => {
    const name = row.name?.trim()
    if (!name) return false
    const key = `${name}::${row.role}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** The final authority (DPP) signs the letter and is never listed in NAKLA. */
function isFinalAuthority(approver: Approver): boolean {
  if (approver.roleCode === 'FINAL_AUTHORITY') return true
  const label = `${approver.role ?? ''}`
  return /final\s*authority|mkurugenzi wa mashtaka|dpp/i.test(label)
}

const NAKLA_SUFFIX = 'Afisi ya Mkurugenzi wa Mashtaka, Zanzibar.'

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/\n{2,}/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean)
        .map((paragraph, index) => (
          <p key={index} style={{ margin: '0 0 10px' }}>
            {paragraph.split('\n').map((line, lineIndex, lines) => (
              <React.Fragment key={lineIndex}>
                {line}
                {lineIndex < lines.length - 1 ? <br /> : null}
              </React.Fragment>
            ))}
          </p>
        ))}
    </>
  )
}

export interface LetterViewProps {
  request: LeaveRequest
  /** Kept for existing call sites; the letter itself is signed by the DPP. */
  signatures?: SignatureSeal[]
  /** Resolved chain when the request payload does not carry assignments. */
  chain?: ChainItem[]
  /** The payload captured by the HR final-processing modal. */
  letter?: LetterData | null
  /** Explicit approver list for the NAKLA section. */
  approvers?: Approver[]
}

/**
 * Official DPP Zanzibar response letter. Designed as an A4 sheet (794 × 1123
 * px at 96 dpi) so browser print / PDF export keeps the government layout.
 */
export function LetterView({ request, chain = [], letter = null, approvers }: LetterViewProps) {
  const { employees, allZones, allDepts } = useLeave()

  const employee = employees.find((row) => row.id === request.employeeId) ?? getEmployee(request.employeeId)
  const employeeById = React.useMemo(() => new Map(employees.map((row) => [row.id, row])), [employees])

  // NAKLA prints each approver's position title, not their workflow role. The
  // title comes from the supplied approver, else from the live employee record
  // (matched by id first, then by exact name).
  const positionFor = (approver: Approver): string => {
    const explicit = approver.position?.trim()
    if (explicit) return explicit
    const byId = approver.id ? employeeById.get(approver.id) : undefined
    if (byId?.title?.trim()) return byId.title.trim()
    const byName = employees.find((row) => row.name === approver.name)
    return byName?.title?.trim() ?? ''
  }
  const leaveType = getLeaveTypeSafe(request.leaveTypeId)
  const leaveName = leaveType?.swahili || leaveType?.name || request.leaveTypeId
  // The subject already says "LIKIZO YA", so avoid "LIKIZO YA LIKIZO YA ...".
  const leaveSubject = leaveName.replace(/^likizo\s+ya\s+/i, '')
  const department = allDepts.find((row) => row.id === employee?.departmentId)?.name ?? (employee ? getDept(employee.departmentId)?.name : undefined) ?? '—'
  const zone = allZones.find((row) => row.id === employee?.zoneId)?.name ?? (employee ? getZone(employee.zoneId)?.name : undefined) ?? '—'

  const reference = letter?.referenceNumber?.trim() || request.referenceNumber?.trim() || request.ref
  const body = cleanLetterBody(letter?.letterBody?.trim() || request.letterBody?.trim() || '')

  const issuedAt = request.letterIssuedAt ?? request.decidedAt ?? request.submittedAt ?? request.createdAt
  const issueDate = formatSwDate(issuedAt)

  // Approvers come from the explicit prop when the caller has it; otherwise
  // from the resolved chain, and finally from the request's own step history.
  const chainApprovers: Approver[] = approvers && approvers.length > 0
    ? approvers
    : letterSteps(request, chain).map((step) => ({
        name: step.assigneeName ?? '—',
        role: step.roleLabel ?? String(step.role ?? ''),
        roleCode: step.role,
        id: step.assigneeId,
      }))

  // The DPP (final authority) signs the letter, so they never appear in NAKLA.
  const copyApprovers = dedupeApprovers(chainApprovers).filter((row) => !isFinalAuthority(row))

  // NAKLA list originates from the approval workflow chain (the people who
  // actually approved the request), rather than a hand-written list. The
  // accounting officer is appended only when the leave is paid.
  const copies = dedupeApprovers([
    ...copyApprovers,
    ...(request.isPaid
      ? [{ name: 'Mhasibu / Accounting Officer', role: '', roleCode: '' }]
      : []),
  ])

  return (
    <div
      className="letter-page"
      lang="sw"
      style={{
        width: 794,
        minHeight: 1123,
        boxSizing: 'border-box',
        padding: '40px 56px 48px',
        background: '#fff',
        color: INK,
        fontFamily: LETTER_FONT,
        display: 'flex',
        flexDirection: 'column',
        margin: '0 auto',
        boxShadow: '0 12px 40px rgba(20,32,43,0.12)',
      }}
    >
      <style>{`@page{size:A4;margin:0}@media print{.letter-page{box-shadow:none!important;margin:0!important}}`}</style>
      {/* ── Letterhead ────────────────────────────────────────────────── */}
      <header style={{ textAlign: 'center' }}>
        <img
          src="/smz.png"
          alt="Nembo ya Serikali ya Mapinduzi ya Zanzibar"
          style={{ height: 68, width: 'auto', objectFit: 'contain', margin: '0 auto 6px', display: 'block' }}
        />
        <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase', color: INK }}>
          Serikali ya Mapinduzi ya Zanzibar
        </div>
        <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', color: ACCENT, marginTop: 2 }}>
          Afisi ya Mkurugenzi wa Mashtaka
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 24, marginTop: 10, fontSize: 10.5, color: MUTED, textAlign: 'left' }}>
          <div>
            S.L.P 1327, MIEMBENI - ZANZIBAR
            <br />
            Barua Pepe: dppznz@dppznz.go.tz
          </div>
          <div style={{ textAlign: 'right' }}>
            Simu: +255-24-2233567
            <br />
            Nukushi: +255-24-2233564
            <br />
            Tovuti: www.dppznz.go.tz
          </div>
        </div>

        <div style={{ borderBottom: `2.5px solid ${RULE}`, marginTop: 12 }} />
      </header>

      {/* ── Reference / date ──────────────────────────────────────────── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24, marginTop: 20, fontSize: 13 }}>
        <div>
          <strong>Kumb. Na:</strong> {reference}
        </div>
        <div style={{ textAlign: 'right' }}>{issueDate}</div>
      </div>

      {/* ── Addressee ─────────────────────────────────────────────────── */}
      <div style={{ marginTop: 18, fontSize: 13, lineHeight: 1.55 }}>
        <div>NDG. {employee?.name ?? '—'}</div>
        <div>AFISI YA MKURUGENZI WA MASHTAKA,</div>
        <div>ZANZIBAR.</div>
      </div>

      {/* ── Subject ───────────────────────────────────────────────────── */}
      <h2
        style={{
          margin: '22px 0 16px',
          fontSize: 14.5,
          fontWeight: 700,
          textTransform: 'uppercase',
          textAlign: 'center',
          textDecoration: 'underline',
          textUnderlineOffset: 4,
        }}
      >
        KUH: OMBI LA LIKIZO YA {leaveSubject.toUpperCase()}
      </h2>

      {/* ── Body ──────────────────────────────────────────────────────── */}
      <div style={{ flex: 1, fontSize: 13.5, lineHeight: 1.72, textAlign: 'justify' }}>
        {body ? (
          <Paragraphs text={body} />
        ) : (
          <>
            <p style={{ margin: '0 0 10px' }}>
              Ombi lako la {leaveName} la mwaka {new Date(issuedAt).getFullYear()} limeidhinishwa.
            </p>
            {request.reason?.trim() && (
              <p style={{ margin: '0 0 10px' }}>Sababu ya ombi: {request.reason.trim()}</p>
            )}
          </>
        )}
      </div>

      {/* ── Sign-off ──────────────────────────────────────────────────── */}
      <div style={{ marginTop: 28, textAlign: 'center', fontSize: 13, lineHeight: 1.55 }}>
        <div style={{ marginTop: 20 }}>Ahsante,</div>
        <div style={{ marginTop: 26, letterSpacing: '.06em' }}>..................................</div>
        <div style={{ fontWeight: 700, marginTop: 6 }}>MWANDAWA I. OTHMAN,</div>
        <div>/MKURUGENZI WA MASHTAKA,</div>
        <div>AFISI YA MKURUGENZI WA MASHTAKA,</div>
        <div>ZANZIBAR.</div>
      </div>

      {/* ── Copies ────────────────────────────────────────────────────── */}
      <section style={{ marginTop: 26, fontSize: 11.5, lineHeight: 1.65 }}>
        <div style={{ fontWeight: 700, marginBottom: 4 }}>NAKLA:-</div>
        <ol style={{ margin: 0, paddingLeft: 18 }}>
          {copies.map((copy, index) => {
            const position = positionFor(copy)
            return (
              <li key={`${copy.name}-${index}`}>
                {copy.name}
                {position ? `, ${position}` : ''}, {NAKLA_SUFFIX}
              </li>
            )
          })}
        </ol>
      </section>

      <div style={{ marginTop: 14, fontSize: 9.5, color: MUTED, textAlign: 'center' }}>
        {department} · {zone}
      </div>
    </div>
  )
}

/** Print the letter through an isolated iframe so surrounding app chrome is excluded. */
export function printLetter(page: HTMLElement): void {
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.cssText = 'position:absolute;left:-10000px;top:0;width:794px;height:1123px;border:0;visibility:hidden'
  document.body.appendChild(iframe)
  const doc = iframe.contentDocument
  if (!doc) {
    iframe.remove()
    return
  }
  doc.open()
  doc.write(`<!doctype html><html lang="sw"><head><meta charset="utf-8"><title>Barua ya Likizo</title><style>body{font-family:Georgia,"Times New Roman",Times,serif}</style></head><body style="margin:0;background:#fff">${page.outerHTML}</body></html>`)
  doc.close()
  const go = () => {
    try {
      iframe.contentWindow?.focus()
      iframe.contentWindow?.print()
    } finally {
      window.setTimeout(() => iframe.remove(), 1500)
    }
  }
  const fonts = doc.fonts?.ready as Promise<unknown> | undefined
  if (fonts) void Promise.race([fonts, new Promise((resolve) => window.setTimeout(resolve, 1200))]).then(go, go)
  else window.setTimeout(go, 300)
}

export default LetterView
