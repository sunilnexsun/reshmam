'use client'
import { useState } from 'react'
import { Boxes, MessageCircle, Phone } from 'lucide-react'
import { Button, Field, InfoList, Modal, Select, StatusBadge, Textarea, useToast } from '@admin/_components/ui'
import { useAuth } from '@admin/_lib/auth'
import { dateTime } from '@admin/_lib/format'
import { useNavigate } from '@admin/_lib/navigation'
import { updateItem } from '@admin/_lib/store'

export const ENQUIRY_STATUSES = ['New', 'In Progress', 'Resolved', 'Closed']

export function enquiryWhatsAppUrl(enquiry, subjectText) {
  let digits = String(enquiry?.phone || '').replace(/\D/g, '')
  if (!digits || digits.length < 10) return ''
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  if (digits.length === 10) digits = `91${digits}`
  const subject = subjectText || enquiry?.subjectLabel || enquiry?.subject || 'General Enquiry'
  const text = `Hi ${enquiry?.name || 'there'}, regarding your RESHMAM ${subject} enquiry.`
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

export default function EnquiryModal({ enquiry, canManage, onClose }) {
  const toast = useToast()
  const navigate = useNavigate()
  const { can, user } = useAuth()
  const canCreateBulkOrder = can('orders', 'manage')
  const [status, setStatus] = useState(() => enquiry?.status || 'New')
  const [notes, setNotes] = useState(() => enquiry?.notes || '')

  if (!enquiry) return null

  const subjectText = enquiry.subjectLabel || enquiry.subject || 'General Enquiry'
  const isBulk = Boolean(enquiry.isBulk || enquiry.subject === 'bulk-orders' || enquiry.subject === 'retail-partnership')
  const waUrl = enquiryWhatsAppUrl(enquiry, subjectText)

  const handleSave = (e) => {
    e.preventDefault()
    if (!canManage) return
    updateItem('enquiry', enquiry.id, {
      status,
      notes: notes.trim(),
      updatedBy: user?.name || 'Admin',
    })
    toast.success(`Enquiry from "${enquiry.name}" updated to ${status}`)
    onClose()
  }

  return (
    <Modal
      open={!!enquiry}
      onClose={onClose}
      title={enquiry.name}
      subtitle={`${subjectText} · Ref ${enquiry.id}`}
      size="lg"
      footer={
        <>
          {isBulk && canCreateBulkOrder && (
            <Button
              type="button"
              variant="outline"
              icon={Boxes}
              onClick={() => {
                onClose()
                navigate(`/orders?type=bulk&enquiryId=${encodeURIComponent(enquiry.id)}`)
              }}
              className="mr-auto"
            >
              Create Bulk Order
            </Button>
          )}
          {waUrl && (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 text-sm font-medium text-emerald-700 transition hover:bg-emerald-100"
            >
              <MessageCircle className="h-4 w-4" aria-hidden />
              Reply on WhatsApp
            </a>
          )}
          <Button variant="outline" onClick={onClose}>
            {canManage ? 'Cancel' : 'Close'}
          </Button>
          {canManage && (
            <Button type="submit" form="enquiry-status-form">
              Save Update
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface/60 px-4 py-3">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted">Current status:</span>
            <StatusBadge status={enquiry.status || 'New'} />
          </div>
          <span className="text-xs text-muted">Received {dateTime(enquiry.createdAt)}</span>
        </div>

        <InfoList
          items={[
            ['Customer Name', enquiry.name],
            [
              'Email',
              enquiry.email ? (
                <a href={`mailto:${enquiry.email}`} className="text-primary hover:underline">
                  {enquiry.email}
                </a>
              ) : (
                '—'
              ),
            ],
            [
              'Phone',
              enquiry.phone ? (
                <a href={`tel:${enquiry.phone}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                  <Phone className="h-3.5 w-3.5" aria-hidden />
                  {enquiry.phone}
                </a>
              ) : (
                '—'
              ),
            ],
            ['Subject', subjectText],
            enquiry.businessName ? ['Business Name', enquiry.businessName] : null,
            enquiry.quantity ? ['Estimated Quantity', enquiry.quantity] : null,
            ['Source', enquiry.source || 'website'],
            enquiry.updatedAt ? ['Last Updated', `${dateTime(enquiry.updatedAt)}${enquiry.updatedBy ? ` · ${enquiry.updatedBy}` : ''}`] : null,
          ]}
        />

        <div>
          <p className="label">Message</p>
          <div className="rounded-lg border border-line bg-surface/50 p-3.5 text-sm leading-relaxed whitespace-pre-wrap text-ink">
            {enquiry.message || '—'}
          </div>
        </div>

        <form id="enquiry-status-form" onSubmit={handleSave} className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
          <Field label="Status" htmlFor="enq-status">
            <Select
              id="enq-status"
              value={status}
              disabled={!canManage}
              onChange={(e) => setStatus(e.target.value)}
              options={ENQUIRY_STATUSES}
            />
          </Field>
          <Field label="Internal Notes" htmlFor="enq-notes" className="sm:col-span-2" hint="Visible to admin staff only">
            <Textarea
              id="enq-notes"
              rows={3}
              value={notes}
              disabled={!canManage}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add follow-up notes, call summary, or resolution details..."
            />
          </Field>
        </form>
      </div>
    </Modal>
  )
}
