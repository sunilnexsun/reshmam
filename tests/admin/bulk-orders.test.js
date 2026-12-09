import { describe, expect, it, vi } from 'vitest'

vi.mock('@admin/_lib/firebase', () => ({
  saveDocument: vi.fn(async () => true),
  deleteDocument: vi.fn(async () => true),
  batchFirestore: vi.fn(async () => true),
  subscribeCollection: vi.fn(() => () => {}),
  getPendingWrites: () => 0,
  getWriteVersion: () => 0,
  authHeader: vi.fn(async () => ({})),
  db: {},
}))

const { awaitingPayment, createBulkOrder, getState, markOrderPaymentPaid } = await import('@admin/_lib/store')
const { isBulkOrder, isManualPayment } = await import('@admin/orders/orderUtils')
const { enquiryWhatsAppUrl } = await import('@admin/enquiries/EnquiryModal')

describe('bulk orders in admin store', () => {
  it('distinguishes bulk orders from regular website orders', () => {
    expect(isBulkOrder({ number: 'RSH-10001' })).toBe(false)
    expect(isBulkOrder({ number: 'BLK-123456', isBulk: true })).toBe(true)
    expect(isBulkOrder({ number: 'ORD-1', orderType: 'bulk' })).toBe(true)
  })

  it('creates a confirmed bulk order, deducts inventory, issues invoice, and computes totals', () => {
    const start = getState()
    const branchId = start.branches[0].id
    const v = start.variants.find((x) => x.branchId === branchId && x.stock >= 5) || start.variants.find((x) => x.stock >= 5)
    const stockBefore = v.stock

    const order = createBulkOrder({
      branchId: v.branchId,
      customerName: 'Murugan Traders',
      businessName: 'Sri Murugan Mart',
      customerPhone: '+91 98765 43210',
      customerEmail: 'murugan@example.com',
      address: { line1: '12 Bazaar St', city: 'Madurai', state: 'Tamil Nadu', pincode: '625001' },
      items: [{ variantId: v.id, qty: 4, price: 250 }],
      shipping: 120,
      discount: 50,
      paymentMethod: 'Bank Transfer / NEFT',
      paymentStatus: 'Pending',
      status: 'Processing',
      notes: 'Wholesale tin delivery',
    })

    expect(order.number).toMatch(/^BLK-\d{6}$/)
    expect(isBulkOrder(order)).toBe(true)
    expect(isManualPayment(order)).toBe(true)
    expect(awaitingPayment(order)).toBe(false)
    expect(order.subtotal).toBe(1000)
    expect(order.total).toBe(1070)
    expect(order.stockDeducted).toBe(true)
    expect(order.invoice?.number).toMatch(/^\D+-\d+$/)

    const updatedVariant = getState().variants.find((x) => x.id === v.id)
    expect(updatedVariant.stock).toBe(stockBefore - 4)

    markOrderPaymentPaid(order.id, { paymentId: 'UTR998877' })
    const paidOrder = getState().orders.find((x) => x.id === order.id)
    expect(paidOrder.paymentStatus).toBe('Paid')
    expect(paidOrder.paymentId).toBe('UTR998877')
  })
})

describe('enquiry WhatsApp link', () => {
  it('formats 10-digit, 0-prefixed, and +91 enquiry phone numbers without enquiry reference ID', () => {
    const u1 = enquiryWhatsAppUrl({ id: 'enq_101', name: 'Kavitha', phone: '9876543210', subjectLabel: 'Bulk Orders' })
    expect(u1).toContain('https://wa.me/919876543210?text=')
    expect(decodeURIComponent(u1)).toBe('https://wa.me/919876543210?text=Hi Kavitha, regarding your RESHMAM Bulk Orders enquiry.')

    const u2 = enquiryWhatsAppUrl({ id: 'enq_102', name: 'Arun', phone: '+91 97877 22272', subject: 'general' })
    expect(u2).toContain('https://wa.me/919787722272?text=')
    expect(decodeURIComponent(u2)).not.toContain('enq_102')

    expect(enquiryWhatsAppUrl({ id: 'enq_103', name: 'No Phone', phone: '' })).toBe('')
  })
})
