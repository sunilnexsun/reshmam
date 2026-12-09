'use client'
import { useMemo, useState } from 'react'
import { CheckCircle2, Clock, Download, Eye, ExternalLink, Inbox, Mail, MessageCircle, Trash2 } from 'lucide-react'
import { Button, Card, DataTable, EmptyState, FilterSelect, IconButton, PageHeader, SearchInput, StatCard, StatusBadge, useConfirm, useToast } from '@admin/_components/ui'
import { useAuth } from '@admin/_lib/auth'
import { exportCSV } from '@admin/_lib/export'
import { dateTime, num } from '@admin/_lib/format'
import { useSearchParams } from '@admin/_lib/navigation'
import { removeItem, updateItem, useDb } from '@admin/_lib/store'
import { enquirySubjects } from '@storefront/_lib/validation'
import EnquiryModal, { ENQUIRY_STATUSES, enquiryWhatsAppUrl } from './EnquiryModal'

const SUBJECT_LABELS = Object.fromEntries(enquirySubjects.map((s) => [s.value, s.label]))

export default function EnquiryList() {
  const db = useDb()
  const toast = useToast()
  const confirm = useConfirm()
  const { can, user } = useAuth()
  const canManage = can('customers', 'manage')
  const [params, setParams] = useSearchParams()

  const [search, setSearch] = useState('')
  const statusParam = params.get('status')
  const statusFilter = ENQUIRY_STATUSES.includes(statusParam) ? statusParam : 'all'
  const setStatusFilter = (next) => {
    setParams((p) => {
      if (next === 'all') p.delete('status')
      else p.set('status', next)
      return p
    }, { replace: true })
  }
  const [subjectFilter, setSubjectFilter] = useState('all')
  const [selected, setSelected] = useState(null)

  const enquiries = useMemo(() => {
    const list = Array.isArray(db.enquiry) ? db.enquiry : []
    return [...list].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
  }, [db.enquiry])

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase()
    return enquiries.filter((e) => {
      const status = e.status || 'New'
      const matchStatus = statusFilter === 'all' || status === statusFilter
      const matchSubject = subjectFilter === 'all' || e.subject === subjectFilter
      const subjectText = (e.subjectLabel || SUBJECT_LABELS[e.subject] || e.subject || '').toLowerCase()
      const matchSearch =
        !s ||
        e.name?.toLowerCase().includes(s) ||
        e.email?.toLowerCase().includes(s) ||
        e.phone?.toLowerCase().includes(s) ||
        e.businessName?.toLowerCase().includes(s) ||
        e.message?.toLowerCase().includes(s) ||
        subjectText.includes(s)
      return matchStatus && matchSubject && matchSearch
    })
  }, [enquiries, search, statusFilter, subjectFilter])

  const totals = useMemo(() => {
    let newCount = 0
    let inProgress = 0
    let resolved = 0
    for (const e of enquiries) {
      const st = e.status || 'New'
      if (st === 'New') newCount += 1
      else if (st === 'In Progress') inProgress += 1
      else if (st === 'Resolved') resolved += 1
    }
    return { total: enquiries.length, newCount, inProgress, resolved }
  }, [enquiries])

  const changeStatus = (item, nextStatus) => {
    if (!canManage || (item.status || 'New') === nextStatus) return
    updateItem('enquiry', item.id, { status: nextStatus, updatedBy: user?.name || 'Admin' })
    toast.success(`Enquiry from "${item.name}" marked as ${nextStatus}`)
  }

  const handleDelete = async (item) => {
    const ok = await confirm({
      title: `Delete enquiry from "${item.name}"?`,
      message: 'This enquiry will be permanently removed from Firestore.',
      confirmText: 'Delete Enquiry',
      danger: true,
    })
    if (!ok) return
    removeItem('enquiry', item.id)
    toast.success(`Deleted enquiry from "${item.name}"`)
  }

  const onExport = () => {
    exportCSV(`reshmam-enquiries-${new Date().toISOString().slice(0, 10)}`, filtered, [
      { label: 'ID', key: 'id' },
      { label: 'Name', key: 'name' },
      { label: 'Email', key: 'email' },
      { label: 'Phone', key: 'phone' },
      { label: 'Subject', value: (e) => e.subjectLabel || SUBJECT_LABELS[e.subject] || e.subject || '' },
      { label: 'Business Name', key: 'businessName' },
      { label: 'Estimated Quantity', key: 'quantity' },
      { label: 'Message', key: 'message' },
      { label: 'Status', value: (e) => e.status || 'New' },
      { label: 'Notes', key: 'notes' },
      { label: 'Received At', key: 'createdAt' },
    ])
    toast.success(`Exported ${filtered.length} enquiries`)
  }

  const columns = [
    {
      key: 'name',
      label: 'Customer',
      sortable: true,
      render: (e) => (
        <div className="min-w-0">
          <p className="font-semibold text-ink">{e.name}</p>
          <p className="truncate text-xs text-muted">{e.email}</p>
          {e.phone && <p className="text-xs text-muted">{e.phone}</p>}
          {e.businessName && <p className="mt-0.5 text-[11px] font-medium text-primary">{e.businessName}</p>}
        </div>
      ),
    },
    {
      key: 'subject',
      label: 'Subject',
      sortable: true,
      sortValue: (e) => e.subjectLabel || SUBJECT_LABELS[e.subject] || e.subject || '',
      render: (e) => (
        <div className="space-y-1">
          <span className="inline-flex rounded-md bg-surface px-2.5 py-1 text-xs font-medium text-ink">
            {e.subjectLabel || SUBJECT_LABELS[e.subject] || e.subject || 'General Enquiry'}
          </span>
          {e.quantity && <p className="text-[11px] text-muted">Qty: {e.quantity}</p>}
        </div>
      ),
    },
    {
      key: 'message',
      label: 'Message',
      render: (e) => (
        <div className="max-w-sm">
          <p className="line-clamp-2 text-xs text-ink">{e.message}</p>
          {e.notes && <p className="mt-0.5 line-clamp-1 text-[11px] text-muted">Note: {e.notes}</p>}
        </div>
      ),
    },
    {
      key: 'createdAt',
      label: 'Received',
      sortable: true,
      render: (e) => <span className="whitespace-nowrap text-xs text-muted">{dateTime(e.createdAt)}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      sortValue: (e) => e.status || 'New',
      render: (e) => {
        const current = e.status || 'New'
        return canManage ? (
          <div className="flex items-center gap-2">
            <StatusBadge status={current} />
            <select
              aria-label={`Change status for ${e.name}`}
              value={current}
              onChange={(ev) => changeStatus(e, ev.target.value)}
              className="input h-8 w-auto min-w-[7.5rem] pr-7 text-xs"
            >
              {ENQUIRY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <StatusBadge status={current} />
        )
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (e) => {
        const waUrl = enquiryWhatsAppUrl(e, e.subjectLabel || SUBJECT_LABELS[e.subject] || e.subject)
        return (
          <div className="flex justify-end gap-1">
            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={`Reply on WhatsApp to ${e.name}`}
                aria-label={`Reply on WhatsApp to ${e.name}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-emerald-600 transition hover:bg-emerald-50"
              >
                <MessageCircle className="h-4 w-4" aria-hidden />
              </a>
            )}
            <IconButton icon={Eye} label={`View enquiry from ${e.name}`} size="sm" variant="primary" onClick={() => setSelected(e)} />
            {canManage && (
              <IconButton icon={Trash2} label={`Delete enquiry from ${e.name}`} size="sm" variant="danger" onClick={() => handleDelete(e)} />
            )}
          </div>
        )
      },
    },
  ]

  return (
    <>
      <PageHeader
        title="Enquiries"
        subtitle="Review customer enquiries submitted from the website contact form and update their status."
        breadcrumbs={[{ label: 'Enquiries' }]}
        actions={
          <>
            <a
              href="/contact"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-sm font-medium text-ink transition hover:bg-surface"
            >
              <ExternalLink className="h-4 w-4" aria-hidden />
              View Contact Form
            </a>
            <Button variant="outline" icon={Download} onClick={onExport}>
              Export CSV
            </Button>
          </>
        }
      />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Enquiries" value={num(totals.total)} icon={Inbox} hint="Stored in Firestore" />
        <StatCard label="New" value={num(totals.newCount)} icon={Mail} tone="amber" hint="Awaiting response" />
        <StatCard label="In Progress" value={num(totals.inProgress)} icon={Clock} tone="blue" hint="Being followed up" />
        <StatCard label="Resolved" value={num(totals.resolved)} icon={CheckCircle2} tone="green" hint="Completed" />
      </div>

      <Card bodyClassName="p-0">
        <div className="flex flex-col gap-3 border-b border-line p-4 md:flex-row md:items-center">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search name, email, phone or message..."
            className="w-full md:max-w-xs"
          />
          <FilterSelect
            label="Subject"
            value={subjectFilter}
            onChange={setSubjectFilter}
            allLabel="All Subjects"
            options={enquirySubjects.map((s) => ({ value: s.value, label: s.label }))}
          />
          <FilterSelect
            label="Status"
            value={statusFilter}
            onChange={setStatusFilter}
            allLabel="All Statuses"
            options={ENQUIRY_STATUSES}
          />
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={Mail}
            title="No enquiries found"
            text={search || statusFilter !== 'all' || subjectFilter !== 'all' ? 'Try adjusting your search or filters.' : 'Enquiries submitted on the website Contact Us page will appear here.'}
          />
        ) : (
          <DataTable columns={columns} rows={filtered} />
        )}
      </Card>

      {selected && <EnquiryModal key={selected.id} enquiry={selected} canManage={canManage} onClose={() => setSelected(null)} />}
    </>
  )
}
