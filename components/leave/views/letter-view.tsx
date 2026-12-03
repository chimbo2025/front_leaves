'use client'

import * as React from 'react'
import { useLeave } from '@/components/leave/leave-context'
import {
  getDept,
  getEmployee,
  getLeaveTypeSafe,
  getZone,
  type LeaveRequest,
  type LetterData,
} from '@/lib/leave'
import { leaveApi, type ChainItem, type NakalaRecipient, type SignatureSeal } from '@/lib/leave-api'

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
  /** Ceremony signature seals; fetched from the server when not supplied. */
  signatures?: SignatureSeal[]
  /** Resolved chain when the request payload does not carry assignments. */
  chain?: ChainItem[]
  /** The payload captured by the HR final-processing modal. */
  letter?: LetterData | null
  /** A saved letter: print exactly what was stored instead of live data. */
  archived?: { nakala: NakalaRecipient[]; leaveName: string }
}

/**
 * The signature to print on an approved letter: whoever signed the HR step. A
 * chain without an HR step prints the last approval. Another approver's
 * signature is never substituted for a missing HR one.
 */
function signingSeal(request: LeaveRequest, chain: ChainItem[], seals: SignatureSeal[]): SignatureSeal | undefined {
  if (request.status !== 'approved') return undefined
  const approvals = seals
    .filter((seal) => seal.approval_action === 'approved')
    .sort((a, b) => String(a.signed_at ?? '').localeCompare(String(b.signed_at ?? '')))
  const isHr = (role: string) => /^(hr|hr_reviewer)$/i.test(role)
  const hrSeal = approvals.filter((seal) => isHr(seal.step_role ?? '')).pop()
  if (hrSeal) return hrSeal
  const hrSteps = [
    ...request.steps.filter((s) => isHr(String(s.role))).map((s) => s.assigneeId),
    ...chain.filter((c) => isHr(c.role)).map((c) => c.assignee_id ?? ''),
  ]
  if (hrSteps.length === 0) return approvals.pop()
  return approvals.filter((seal) => hrSteps.includes(seal.actor_id)).pop()
}

/**
 * Official DPP Zanzibar response letter. Designed as an A4 sheet (794 × 1123
 * px at 96 dpi) so browser print / PDF export keeps the government layout.
 */
export function LetterView({ request, chain = [], letter = null, signatures = [], archived }: LetterViewProps) {
  const { employees, allZones, allDepts } = useLeave()

  const employee = archived ? undefined : employees.find((row) => row.id === request.employeeId) ?? getEmployee(request.employeeId)
  const leaveType = getLeaveTypeSafe(request.leaveTypeId)
  const leaveName = archived?.leaveName || leaveType?.swahili || leaveType?.name || request.leaveTypeId
  // The subject already says "LIKIZO YA", so avoid "LIKIZO YA LIKIZO YA ...".
  const leaveSubject = leaveName.replace(/^likizo\s+ya\s+/i, '')
  const department = allDepts.find((row) => row.id === employee?.departmentId)?.name ?? (employee ? getDept(employee.departmentId)?.name : undefined) ?? '—'
  const zone = allZones.find((row) => row.id === employee?.zoneId)?.name ?? (employee ? getZone(employee.zoneId)?.name : undefined) ?? '—'

  const reference = letter?.referenceNumber?.trim() || request.referenceNumber?.trim() || request.ref
  const body = cleanLetterBody(letter?.letterBody?.trim() || request.letterBody?.trim() || '')

  const issuedAt = request.letterIssuedAt ?? request.decidedAt ?? request.submittedAt ?? request.createdAt
  const issueDate = formatSwDate(issuedAt)

  // NAKALA is resolved by the server from the approval chain and the org
  // structure (the viewer's own staff list may be too narrow to do it here).
  const [nakala, setNakala] = React.useState<NakalaRecipient[] | null>(null)
  const [nakalaFailed, setNakalaFailed] = React.useState(false)
  const [fetchedSeals, setFetchedSeals] = React.useState<SignatureSeal[]>([])

  React.useEffect(() => {
    if (archived) return
    let cancelled = false
    setNakala(null)
    setNakalaFailed(false)
    setFetchedSeals([])
    leaveApi.requests
      .nakala(request.id)
      .then((res) => { if (!cancelled) setNakala(res.data) })
      .catch(() => { if (!cancelled) setNakalaFailed(true) })
    if (request.status === 'approved') {
      leaveApi.requests
        .signaturesFor(request.id)
        .then((res) => { if (!cancelled) setFetchedSeals(res.data) })
        .catch(() => undefined)
    }
    return () => { cancelled = true }
  }, [request.id, request.status, Boolean(archived)])

  const recipients = archived ? archived.nakala : nakala

  const seal = signingSeal(request, chain, signatures.length > 0 ? signatures : fetchedSeals)
  const signerName = seal
    ? seal.actor_name ?? employees.find((row) => row.id === seal.actor_id)?.name ?? ''
    : ''

  // The accounting officer is appended only when the leave is paid.
  const copies: { key: string; name: string; position: string }[] = [
    ...(recipients ?? []).map((r) => ({ key: r.id, name: r.name, position: r.position ?? '' })),
    ...(recipients && request.isPaid ? [{ key: 'accounting', name: 'Mhasibu / Accounting Officer', position: '' }] : []),
  ]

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
        <div>NDG. {employee?.name ?? request.employeeOrg?.name ?? '—'}</div>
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
        {seal?.image_data_url ? (
          // Inline data URL, so print/PDF carries the signature.
          <img src={seal.image_data_url} alt={`Saini ya ${signerName}`} style={{ display: 'block', height: 46, maxWidth: 180, objectFit: 'contain', margin: '8px auto -8px' }} />
        ) : null}
        <div style={{ marginTop: seal?.image_data_url ? 0 : 26, letterSpacing: '.06em' }}>..................................</div>
        {seal ? (
          <div style={{ fontSize: 9.5, color: MUTED, marginTop: 2 }}>
            Saini ya dijiti: {signerName} · {formatSwDate(seal.signed_at)}
          </div>
        ) : null}
        <div style={{ fontWeight: 700, marginTop: 6 }}>MWANDAWA I. OTHMAN,</div>
        <div>/MKURUGENZI WA MASHTAKA,</div>
        <div>AFISI YA MKURUGENZI WA MASHTAKA,</div>
        <div>ZANZIBAR.</div>
      </div>

      {/* ── Copies ────────────────────────────────────────────────────── */}
      <section style={{ marginTop: 26, fontSize: 11.5, lineHeight: 1.65 }}>
        <div style={{ fontWeight: 700, marginBottom: 4 }}>NAKLA:-</div>
        <ol style={{ margin: 0, paddingLeft: 18 }}>
          {copies.map((copy) => (
            <li key={copy.key}>
              {copy.name}
              {copy.position ? `, ${copy.position}` : ''}, {NAKLA_SUFFIX}
            </li>
          ))}
        </ol>
        {nakalaFailed && <div style={{ color: '#9B1C1C' }}>Orodha ya nakala haikupatikana — funga na ufungue barua tena.</div>}
      </section>

      <div style={{ marginTop: 14, fontSize: 9.5, color: MUTED, textAlign: 'center' }}>
        {department === '—' ? request.employeeOrg?.department ?? '—' : department} · {zone === '—' ? request.employeeOrg?.zone ?? '—' : zone}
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
