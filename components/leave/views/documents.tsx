'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, Eye, FileCheck2, FileStack, FileText, Lock, Plus, Printer, Send, ShieldCheck, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { formatDateTime, statusLabel, type Status } from '@/lib/leave'
import { useLeave } from '@/components/leave/leave-context'
import { leaveApi, ApiError, type ArchivedLetter, type LibraryRow } from '@/lib/leave-api'
import { ArchivedLetterView } from '@/components/leave/archived-letter'
import { printLetter } from '@/components/leave/views/letter-view'
import {
  SectionHeading,
  Panel,
  EmptyState,
  Avatar,
  Modal,
  TableToolbar,
  RowMenu,
  ConfirmModal,
  SelectInput,
  StatCard,
  Btn,
  Pagination,
  usePaged,
  type RowMenuItem,
} from '@/components/leave/shared'

const UPLOAD_TYPES = ['Medical certificate', 'Antenatal record', 'Birth certificate', 'Study admission letter', 'Study plan', 'Supporting document']
const ACCEPT = '.pdf,.doc,.docx,.jpg,.jpeg,.png,.webp'

const KIND_FILTERS = [
  { value: 'all', label: 'All documents' },
  { value: 'request_letter', label: 'Request letters' },
  { value: 'response_letter', label: 'Response letters' },
  { value: 'supporting', label: 'Supporting documents' },
  { value: 'official_pdf', label: 'Official PDFs' },
]

function detectType(name: string): string {
  if (/maternity|uzazi|antenatal/i.test(name)) return 'Antenatal record'
  if (/birth|kuzaliwa/i.test(name)) return 'Birth certificate'
  if (/medic|ugonjwa|sick/i.test(name)) return 'Medical certificate'
  if (/study|masomo|admission/i.test(name)) return 'Study admission letter'
  return 'Supporting document'
}

function fileSize(value: string | null): string {
  const bytes = Number(value)
  if (!value) return '—'
  if (!Number.isFinite(bytes)) return value
  if (bytes > 1048576) return `${(bytes / 1048576).toFixed(1)} MB`
  return bytes > 1024 ? `${Math.round(bytes / 1024)} KB` : `${bytes} B`
}

function message(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 404) return 'Hati haipatikani kwenye hifadhi. / Document not found in storage.'
    if (err.status === 403) return 'Hakuna ruhusa ya kuona hati hii. / No permission to view this document.'
    return err.message
  }
  return 'Imeshindikana kufungua hati. / Failed to open the document.'
}

export function DocumentsView() {
  const { requests, addDocument, deleteDocument, typeOf, can, employees } = useLeave()
  const [rows, setRows] = useState<LibraryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [requestId, setRequestId] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [docType, setDocType] = useState('Supporting document')
  const [uploading, setUploading] = useState(false)
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState('all')
  const [letter, setLetter] = useState<ArchivedLetter | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<LibraryRow | null>(null)
  const letterRef = useRef<HTMLDivElement>(null)

  const restrictedVisible = can('documents', 'view_medical_documents')
  const canUpload = can('documents', 'create')
  const canDelete = can('documents', 'delete')

  const load = useCallback(async () => {
    try {
      const res = await leaveApi.library.list()
      setRows(res.data)
    } catch (err) {
      toast.error(message(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const nameOf = (row: LibraryRow) => row.employee_name ?? employees.find((e) => e.id === row.employee_id)?.name ?? '—'

  const filtered = rows.filter((row) => {
    if (kind !== 'all' && row.kind !== kind) return false
    const q = search.trim().toLowerCase()
    return !q || [row.name, row.type, row.request_ref, nameOf(row)].some((v) => v.toLowerCase().includes(q))
  })
  const paged = usePaged(filtered, 8)
  const count = (value: LibraryRow['kind']) => rows.filter((r) => r.kind === value).length

  const open = async (row: LibraryRow) => {
    try {
      if (row.kind === 'supporting') await leaveApi.requests.viewDocument(row.request_id, row.id)
      else if (row.kind === 'official_pdf') await leaveApi.requests.downloadLetter(row.request_id, row.id)
      else setLetter((await leaveApi.library.letter(row.id)).data)
    } catch (err) {
      toast.error(message(err))
    }
  }

  const upload = async () => {
    if (!requestId || !file || uploading) return
    setUploading(true)
    const ok = await addDocument(requestId, file, docType)
    setUploading(false)
    if (!ok) return
    setFile(null)
    setUploadOpen(false)
    await load()
  }

  const buildMenu = (row: LibraryRow): RowMenuItem[] => {
    const isLetter = row.kind === 'request_letter' || row.kind === 'response_letter'
    const items: RowMenuItem[] = [
      { icon: isLetter ? Eye : Download, label: isLetter ? 'View / print letter' : 'View / download', onClick: () => void open(row) },
    ]
    if (canDelete && row.kind === 'supporting') {
      items.push({ icon: Trash2, label: 'Delete document', tone: 'danger', onClick: () => setDeleteTarget(row) })
    }
    return items
  }

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <SectionHeading
        title="Document management"
        subtitle="History of request letters, response letters and supporting documents. Letters are saved automatically; medical and birth records are restricted to authorized HR users."
        actions={
          canUpload ? (
            <Btn onClick={() => setUploadOpen(true)}>
              <Plus className="w-4 h-4" /> Upload document
            </Btn>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard icon={FileStack} label="Documents on file" value={rows.length} hint="Visible to you" tone="teal" />
        <StatCard icon={Send} label="Request letters" value={count('request_letter')} hint="Saved automatically" tone="sky" />
        <StatCard icon={FileCheck2} label="Response letters" value={count('response_letter')} hint="Saved on approval" tone="emerald" />
        <StatCard icon={ShieldCheck} label="Supporting documents" value={count('supporting')} hint="Uploaded files" tone="rose" />
      </div>

      <Panel
        title={`Documents (${filtered.length})`}
        subtitle={restrictedVisible ? 'HR privacy view — restricted medical & birth records visible' : 'Restricted records of other staff are hidden'}
      >
        <TableToolbar
          search={search}
          onSearch={setSearch}
          placeholder="Search name, reference, employee…"
          count={filtered.length}
          filters={[{ label: 'Kind', value: kind, onChange: setKind, options: KIND_FILTERS }]}
        />
        {paged.items.length === 0 ? (
          <EmptyState title={loading ? 'Loading…' : 'No documents match'} hint="Letters appear here once a request is submitted." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[900px]">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-3 px-5 font-semibold">Document</th>
                  <th className="py-3 px-3 font-semibold">Request</th>
                  <th className="py-3 px-3 font-semibold">Employee</th>
                  <th className="py-3 px-3 font-semibold">Saved</th>
                  <th className="py-3 px-3 font-semibold">Details</th>
                  <th className="py-3 px-3 font-semibold text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paged.items.map((row) => (
                  <tr key={row.key} className="text-[13px] align-middle">
                    <td className="py-3 px-5">
                      <button type="button" onClick={() => void open(row)} className="flex items-center gap-2.5 min-w-0 text-left">
                        <span className="h-8 w-8 rounded-lg bg-teal-700/10 grid place-items-center flex-shrink-0">
                          <FileText className="w-4 h-4 text-teal-700" />
                        </span>
                        <span className="min-w-0">
                          <span className="block font-semibold text-foreground truncate max-w-[260px] hover:underline">{row.name}</span>
                          <span className="block text-[11px] text-muted-foreground truncate">{row.type}</span>
                        </span>
                      </button>
                    </td>
                    <td className="py-3 px-3 font-mono text-muted-foreground whitespace-nowrap">{row.request_ref}</td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <Avatar id={row.employee_id ?? ''} size="sm" />
                        <span className="font-medium text-foreground whitespace-nowrap">{nameOf(row)}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-muted-foreground whitespace-nowrap">{row.saved_at ? formatDateTime(row.saved_at) : '—'}</td>
                    <td className="py-3 px-3 text-[11px] text-muted-foreground">
                      {row.kind === 'supporting' ? (
                        <>
                          <span className="block">{fileSize(row.size)}{row.uploaded_by ? ` · ${row.uploaded_by}` : ''}</span>
                          {row.restricted && (
                            <span className="inline-flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-300"><Lock className="w-2.5 h-2.5" /> HR only</span>
                          )}
                        </>
                      ) : (
                        statusLabel(row.status as Status)
                      )}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <RowMenu items={buildMenu(row)} label="Manage" />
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
        open={letter !== null}
        onClose={() => setLetter(null)}
        title={letter?.kind === 'response' ? 'Barua ya Majibu' : 'Barua ya Ombi la Likizo'}
        subtitle={letter ? `Version ${letter.version}${letter.saved_at ? ` · saved ${formatDateTime(letter.saved_at)}` : ''}` : undefined}
        size="xl"
        footer={
          <Btn onClick={() => { const page = letterRef.current?.querySelector<HTMLElement>('.letter-page'); if (page) printLetter(page) }}>
            <Printer className="h-3.5 w-3.5" /> Chapisha / Print
          </Btn>
        }
      >
        <div ref={letterRef} className="overflow-x-auto pb-1">
          {letter && <ArchivedLetterView saved={letter} />}
        </div>
      </Modal>

      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload a supporting document"
        subtitle="Medical and birth records are automatically restricted to authorized users."
        size="md"
        footer={
          <Btn onClick={() => void upload()} disabled={!requestId || !file || uploading}>
            <Upload className="w-3.5 h-3.5" /> {uploading ? 'Uploading…' : 'Secure upload'}
          </Btn>
        }
      >
        <div className="space-y-4">
          <SelectInput label="Attach to request" value={requestId} onChange={(e) => setRequestId(e.target.value)}>
            <option value="">Select a request…</option>
            {requests.map((r) => (
              <option key={r.id} value={r.id}>
                {r.ref} · {employees.find((e) => e.id === r.employeeId)?.name ?? r.employeeOrg?.name ?? ''} · {typeOf(r.leaveTypeId)?.name ?? r.leaveTypeId}
              </option>
            ))}
          </SelectInput>
          <div>
            <label className="text-[12px] font-semibold text-foreground block mb-1.5">File (up to 10 MB)</label>
            <input
              type="file"
              accept={ACCEPT}
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null
                setFile(picked)
                if (picked) setDocType(detectType(picked.name))
              }}
              className="w-full text-sm text-foreground file:mr-2 file:rounded file:border-0 file:bg-teal-50 file:px-2 file:py-1 file:text-[12px] file:font-semibold file:text-teal-700"
            />
          </div>
          <SelectInput label="Document type" value={docType} onChange={(e) => setDocType(e.target.value)}>
            {UPLOAD_TYPES.map((t) => <option key={t}>{t}</option>)}
          </SelectInput>
        </div>
      </Modal>

      <ConfirmModal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Delete document?"
        confirmLabel="Delete"
        message={
          <p>
            <span className="font-semibold text-foreground">{deleteTarget?.name}</span> will be permanently removed from the request.
            The deletion is written to the audit trail.
          </p>
        }
        onConfirm={() => {
          const target = deleteTarget
          setDeleteTarget(null)
          if (target) void deleteDocument(String(target.request_id), String(target.id)).then((ok) => { if (ok) void load() })
        }}
      />
    </div>
  )
}
