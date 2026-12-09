'use client'
import { useMemo, useState } from 'react'
import { Boxes, Plus, Trash2 } from 'lucide-react'
import { Button, Field, Input, Modal, Select, Textarea, useToast } from '@admin/_components/ui'
import { createBulkOrder, useDb } from '@admin/_lib/store'
import { orderGst } from '@admin/_lib/gst'
import { inr } from '@admin/_lib/format'
import { INDIAN_STATES } from '@admin/customers/CustomerFormModal'
import { BULK_PAYMENT_METHODS } from './orderUtils'

const PHONE_RE = /^[6-9]\d{9}$/

function cleanPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '')
  return digits.length > 10 ? digits.slice(-10) : digits
}

export default function BulkOrderModal({ open, onClose, initialEnquiryId = '', onCreated }) {
  return open ? (
    <BulkOrderForm onClose={onClose} initialEnquiryId={initialEnquiryId} onCreated={onCreated} />
  ) : null
}

function BulkOrderForm({ onClose, initialEnquiryId, onCreated }) {
  const db = useDb()
  const toast = useToast()

  const defaultBranchId = useMemo(
    () => db.branches.find((b) => b.id === 'br_rs')?.id || db.branches[0]?.id || 'br_rs',
    [db.branches],
  )
  const productById = useMemo(
    () => Object.fromEntries((db.products || []).map((p) => [p.id, p])),
    [db.products],
  )
  const bulkEnquiries = useMemo(() => {
    const list = Array.isArray(db.enquiry) ? db.enquiry : []
    return [...list]
      .sort((a, b) => {
        const aBulk = a.isBulk || a.subject === 'bulk-orders' || a.subject === 'retail-partnership' ? 1 : 0
        const bBulk = b.isBulk || b.subject === 'bulk-orders' || b.subject === 'retail-partnership' ? 1 : 0
        if (aBulk !== bBulk) return bBulk - aBulk
        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      })
  }, [db.enquiry])

  const startEnquiry = useMemo(
    () => (initialEnquiryId ? bulkEnquiries.find((e) => e.id === initialEnquiryId) : null),
    [bulkEnquiries, initialEnquiryId],
  )

  const [branchId, setBranchId] = useState(defaultBranchId)
  const branchVariants = useMemo(() => {
    const forBranch = (db.variants || []).filter((v) => v.branchId === branchId && v.status !== 'Inactive')
    return forBranch.length ? forBranch : (db.variants || []).filter((v) => v.status !== 'Inactive')
  }, [db.variants, branchId])

  const firstVariant = branchVariants[0]
  const [enquiryId, setEnquiryId] = useState(() => startEnquiry?.id || '')
  const [customerId, setCustomerId] = useState('')
  const [customerName, setCustomerName] = useState(() => startEnquiry?.name || '')
  const [businessName, setBusinessName] = useState(() => startEnquiry?.businessName || '')
  const [customerPhone, setCustomerPhone] = useState(() => startEnquiry?.phone || '')
  const [customerEmail, setCustomerEmail] = useState(() => startEnquiry?.email || '')
  const [customerGstin, setCustomerGstin] = useState('')
  const [line1, setLine1] = useState('')
  const [line2, setLine2] = useState('')
  const [city, setCity] = useState('')
  const [stateName, setStateName] = useState('Tamil Nadu')
  const [pincode, setPincode] = useState('')

  const [items, setItems] = useState(() =>
    firstVariant
      ? [{ key: 'row_1', variantId: firstVariant.id, qty: 10, price: Number(firstVariant.price || 0) }]
      : [],
  )
  const [shipping, setShipping] = useState('0')
  const [discount, setDiscount] = useState('0')
  const [paymentMethod, setPaymentMethod] = useState(BULK_PAYMENT_METHODS[0])
  const [paymentStatus, setPaymentStatus] = useState('Paid')
  const [paymentId, setPaymentId] = useState('')
  const [orderStatus, setOrderStatus] = useState('Processing')
  const [notes, setNotes] = useState(() =>
    startEnquiry
      ? [startEnquiry.quantity ? `Requested qty: ${startEnquiry.quantity}` : '', startEnquiry.message]
          .filter(Boolean)
          .join(' · ')
      : '',
  )
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const handleSelectEnquiry = (id) => {
    setEnquiryId(id)
    if (!id) return
    const enq = bulkEnquiries.find((e) => e.id === id)
    if (!enq) return
    setCustomerId('')
    setCustomerName(enq.name || '')
    setBusinessName(enq.businessName || '')
    setCustomerPhone(enq.phone || '')
    setCustomerEmail(enq.email || '')
    setNotes(
      [enq.quantity ? `Requested qty: ${enq.quantity}` : '', enq.message].filter(Boolean).join(' · '),
    )
  }

  const handleSelectCustomer = (id) => {
    setCustomerId(id)
    if (!id) return
    const cust = (db.customers || []).find((c) => c.id === id)
    if (!cust) return
    setEnquiryId('')
    setCustomerName(cust.name || '')
    setCustomerPhone(cust.phone || '')
    setCustomerEmail(cust.email || '')
    setLine1(cust.address?.line1 || cust.address?.street || '')
    setLine2(cust.address?.line2 || '')
    setCity(cust.address?.city || '')
    setStateName(cust.address?.state || 'Tamil Nadu')
    setPincode(cust.address?.pincode || '')
  }

  const handleBranchChange = (nextBranchId) => {
    setBranchId(nextBranchId)
    const nextList = (db.variants || []).filter((v) => v.branchId === nextBranchId && v.status !== 'Inactive')
    if (!nextList.length) return
    setItems((prev) =>
      prev.map((row) => {
        const cur = db.variants.find((v) => v.id === row.variantId)
        if (!cur) return row
        const match = nextList.find(
          (v) => v.productId === cur.productId && String(v.size).toLowerCase() === String(cur.size).toLowerCase(),
        )
        return match ? { ...row, variantId: match.id, price: Number(match.price || row.price) } : row
      }),
    )
  }

  const addItemRow = () => {
    const used = new Set(items.map((i) => i.variantId))
    const nextV = branchVariants.find((v) => !used.has(v.id)) || branchVariants[0]
    if (!nextV) return
    setItems((prev) => [
      ...prev,
      { key: `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, variantId: nextV.id, qty: 10, price: Number(nextV.price || 0) },
    ])
  }

  const updateItemRow = (key, patch) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row
        if (patch.variantId && patch.variantId !== row.variantId) {
          const v = db.variants.find((x) => x.id === patch.variantId)
          return { ...row, variantId: patch.variantId, price: v ? Number(v.price || 0) : row.price }
        }
        return { ...row, ...patch }
      }),
    )
  }

  const removeItemRow = (key) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev))
  }

  const subtotal = useMemo(
    () =>
      Math.round(
        items.reduce((sum, it) => sum + Math.max(0, Number(it.price) || 0) * Math.max(0, Number(it.qty) || 0), 0) * 100,
      ) / 100,
    [items],
  )
  const shipNum = Math.max(0, Number(shipping) || 0)
  const discNum = Math.max(0, Number(discount) || 0)
  const grandTotal = Math.max(0, Math.round((subtotal + shipNum - discNum) * 100) / 100)
  const gstEst = useMemo(() => {
    const gstItems = items.map((it) => {
      const v = db.variants.find((x) => x.id === it.variantId)
      const p = v ? productById[v.productId] : null
      const qty = Math.max(1, Number(it.qty) || 1)
      const price = Math.max(0, Number(it.price) || 0)
      return { gst: Number(p?.gst ?? 5), total: price * qty }
    })
    return orderGst({ items: gstItems, subtotal, discount: discNum })
  }, [items, db.variants, productById, subtotal, discNum])

  const submit = (e) => {
    e.preventDefault()
    const nextErr = {}
    if (!customerName.trim()) nextErr.customerName = 'Contact name is required'
    const phoneDigits = cleanPhone(customerPhone)
    if (!PHONE_RE.test(phoneDigits)) nextErr.customerPhone = 'Enter a valid 10-digit Indian mobile number'
    if (!line1.trim()) nextErr.line1 = 'Delivery address is required'
    if (!city.trim()) nextErr.city = 'City is required'
    const cleanPin = pincode.replace(/\D/g, '')
    if (cleanPin && !/^[1-9]\d{5}$/.test(cleanPin)) nextErr.pincode = 'Enter a valid 6-digit PIN code'
    if (!items.length || items.some((i) => !i.variantId || !(Number(i.qty) >= 1))) {
      nextErr.items = 'Each product row needs a valid variant and quantity of at least 1'
    }
    setErrors(nextErr)
    if (Object.keys(nextErr).length) return

    setSaving(true)
    try {
      const created = createBulkOrder({
        branchId,
        enquiryId: enquiryId || undefined,
        customerId: customerId || undefined,
        customerName: customerName.trim(),
        businessName: businessName.trim(),
        customerPhone: `+91 ${phoneDigits.slice(0, 5)} ${phoneDigits.slice(5)}`,
        customerEmail: customerEmail.trim(),
        customerGstin: customerGstin.trim().toUpperCase(),
        address: {
          line1: line1.trim(),
          line2: line2.trim(),
          city: city.trim(),
          state: stateName,
          pincode: cleanPin,
        },
        items: items.map((i) => ({
          variantId: i.variantId,
          qty: Math.max(1, Math.round(Number(i.qty) || 1)),
          price: Math.max(0, Number(i.price) || 0),
        })),
        shipping: shipNum,
        discount: discNum,
        paymentMethod,
        paymentStatus,
        paymentId: paymentId.trim(),
        status: orderStatus,
        notes: notes.trim(),
      })
      toast.success(`Bulk order ${created.number} created`)
      onCreated?.(created)
      onClose()
    } catch (err) {
      toast.error(err.message || 'Could not create bulk order')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={
        <span className="flex items-center gap-2">
          <Boxes className="h-5 w-5 text-primary" aria-hidden />
          Add Bulk / Wholesale Order
        </span>
      }
      subtitle="Create a B2B or wholesale order with custom bulk pricing and stock tracking."
      footer={
        <>
          <div className="mr-auto text-left text-xs text-muted">
            Total: <strong className="text-sm text-ink">{inr(grandTotal, true)}</strong>{' '}
            <span className="hidden sm:inline">(incl. GST {inr(gstEst, true)})</span>
          </div>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="bulk-order-form" loading={saving}>Create Bulk Order</Button>
        </>
      }
    >
      <form id="bulk-order-form" onSubmit={submit} noValidate className="space-y-6">
        {/* Quick prefill */}
        <div className="grid gap-4 rounded-xl border border-line bg-surface/60 p-4 sm:grid-cols-3">
          <Field label="Prefill from Enquiry" htmlFor="bo-enq" hint="Website bulk enquiries">
            <Select
              id="bo-enq"
              value={enquiryId}
              onChange={(e) => handleSelectEnquiry(e.target.value)}
              options={[
                { value: '', label: '— None (enter manually) —' },
                ...bulkEnquiries.map((e) => ({
                  value: e.id,
                  label: `${e.name}${e.businessName ? ` · ${e.businessName}` : ''}${e.quantity ? ` (${e.quantity})` : ''}`,
                })),
              ]}
            />
          </Field>
          <Field label="Prefill Existing Customer" htmlFor="bo-cust">
            <Select
              id="bo-cust"
              value={customerId}
              onChange={(e) => handleSelectCustomer(e.target.value)}
              options={[
                { value: '', label: '— Select customer —' },
                ...(db.customers || []).slice(0, 120).map((c) => ({
                  value: c.id,
                  label: `${c.name} (${c.phone})`,
                })),
              ]}
            />
          </Field>
          <Field label="Fulfilling Branch" htmlFor="bo-branch">
            <Select
              id="bo-branch"
              value={branchId}
              onChange={(e) => handleBranchChange(e.target.value)}
              options={db.branches.map((b) => ({ value: b.id, label: b.name }))}
            />
          </Field>
        </div>

        {/* Buyer details */}
        <section className="space-y-4">
          <h3 className="text-sm font-semibold text-ink">Buyer & Delivery Details</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Contact Name" required error={errors.customerName} htmlFor="bo-name">
              <Input id="bo-name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="e.g. Rajesh Traders" error={errors.customerName} />
            </Field>
            <Field label="Business / Shop Name" htmlFor="bo-biz">
              <Input id="bo-biz" value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. Sri Murugan Super Mart" />
            </Field>
            <Field label="Phone" required error={errors.customerPhone} htmlFor="bo-phone">
              <Input id="bo-phone" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="9876543210" error={errors.customerPhone} />
            </Field>
            <Field label="Email" htmlFor="bo-email">
              <Input id="bo-email" type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} placeholder="orders@shop.com" />
            </Field>
            <Field label="Customer GSTIN (optional)" htmlFor="bo-gstin">
              <Input id="bo-gstin" className="uppercase" maxLength={15} value={customerGstin} onChange={(e) => setCustomerGstin(e.target.value)} placeholder="33AAAAA0000A1Z5" />
            </Field>
            <Field label="PIN Code" error={errors.pincode} htmlFor="bo-pin" hint="Needed for Shiprocket dispatch">
              <Input id="bo-pin" maxLength={6} value={pincode} onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))} placeholder="628502" error={errors.pincode} />
            </Field>
            <Field label="Address Line 1" required error={errors.line1} htmlFor="bo-line1" className="sm:col-span-2">
              <Input id="bo-line1" value={line1} onChange={(e) => setLine1(e.target.value)} placeholder="Street, building, area" error={errors.line1} />
            </Field>
            <Field label="Address Line 2 / Landmark" htmlFor="bo-line2">
              <Input id="bo-line2" value={line2} onChange={(e) => setLine2(e.target.value)} placeholder="Optional" />
            </Field>
            <Field label="City" required error={errors.city} htmlFor="bo-city">
              <Input id="bo-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Kovilpatti" error={errors.city} />
            </Field>
            <Field label="State" htmlFor="bo-state">
              <Select id="bo-state" value={stateName} onChange={(e) => setStateName(e.target.value)} options={INDIAN_STATES} />
            </Field>
          </div>
        </section>

        {/* Line items */}
        <section className="space-y-3 border-t border-line pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">Bulk Items & Wholesale Rates</h3>
              <p className="text-xs text-muted">Adjust unit rates if offering bulk discounts per item.</p>
            </div>
            <Button type="button" size="sm" variant="outline" icon={Plus} onClick={addItemRow}>Add Item</Button>
          </div>
          {errors.items && <p className="text-xs font-medium text-red-700">{errors.items}</p>}
          <div className="space-y-2.5">
            {items.map((row) => {
              const v = db.variants.find((x) => x.id === row.variantId)
              const lineTotal = (Number(row.price) || 0) * (Number(row.qty) || 0)
              return (
                <div key={row.key} className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface/40 p-3 sm:grid-cols-[minmax(0,1fr)_96px_116px_96px_auto] sm:items-end">
                  <Field label="Product & Size">
                    <Select
                      value={row.variantId}
                      onChange={(e) => updateItemRow(row.key, { variantId: e.target.value })}
                      options={branchVariants.map((opt) => ({
                        value: opt.id,
                        label: `${productById[opt.productId]?.name || 'Product'} – ${opt.size} (Stock: ${opt.stock} · ₹${opt.price})`,
                      }))}
                    />
                  </Field>
                  <Field label="Qty" hint={v ? `Avail: ${v.stock}` : undefined}>
                    <Input
                      type="number"
                      min={1}
                      step={1}
                      value={row.qty}
                      onChange={(e) => updateItemRow(row.key, { qty: e.target.value })}
                    />
                  </Field>
                  <Field label="Unit Price (₹)">
                    <Input
                      type="number"
                      min={0}
                      step={0.01}
                      value={row.price}
                      onChange={(e) => updateItemRow(row.key, { price: e.target.value })}
                    />
                  </Field>
                  <div className="flex items-center justify-between sm:block sm:pb-2 sm:text-right">
                    <span className="text-xs text-muted sm:hidden">Line Total</span>
                    <span className="text-sm font-semibold text-ink">{inr(lineTotal)}</span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label="Remove item"
                    disabled={items.length <= 1}
                    onClick={() => removeItemRow(row.key)}
                    className="justify-self-end text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </Button>
                </div>
              )
            })}
          </div>
        </section>

        {/* Payment & status */}
        <section className="space-y-4 border-t border-line pt-5">
          <h3 className="text-sm font-semibold text-ink">Billing, Payment & Fulfillment</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Shipping / Freight (₹)" htmlFor="bo-ship">
              <Input id="bo-ship" type="number" min={0} step={1} value={shipping} onChange={(e) => setShipping(e.target.value)} />
            </Field>
            <Field label="Extra Discount (₹)" htmlFor="bo-disc">
              <Input id="bo-disc" type="number" min={0} step={1} value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </Field>
            <Field label="Initial Order Status" htmlFor="bo-status" hint={orderStatus === 'Processing' ? 'Deducts inventory & generates GST invoice' : 'Draft / Pending (no stock deducted yet)'}>
              <Select
                id="bo-status"
                value={orderStatus}
                onChange={(e) => setOrderStatus(e.target.value)}
                options={[
                  { value: 'Processing', label: 'Confirmed (Processing)' },
                  { value: 'Pending', label: 'Pending Confirmation' },
                ]}
              />
            </Field>
            <Field label="Payment Method" htmlFor="bo-pmethod">
              <Select
                id="bo-pmethod"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                options={BULK_PAYMENT_METHODS}
              />
            </Field>
            <Field label="Payment Status" htmlFor="bo-pstatus">
              <Select
                id="bo-pstatus"
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value)}
                options={['Paid', 'Pending']}
              />
            </Field>
            <Field label="Transaction / UTR Ref (optional)" htmlFor="bo-pref">
              <Input id="bo-pref" value={paymentId} onChange={(e) => setPaymentId(e.target.value)} placeholder="e.g. NEFT26012345" />
            </Field>
            <Field label="Order Notes / Packing Instructions" htmlFor="bo-notes" className="sm:col-span-3">
              <Textarea id="bo-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Tin packing, lorry transport to Madurai..." />
            </Field>
          </div>
        </section>
      </form>
    </Modal>
  )
}
