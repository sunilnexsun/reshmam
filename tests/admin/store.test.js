import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { orderGst } from '@admin/_lib/gst'
import { buildSeed, SEED_VERSION } from '@admin/_lib/seed'
import { createItem, getState, migrate, removeItem, saveProduct, setState, updateItem } from '@admin/_lib/store'

// In Node there is no localStorage, so the store starts from the seed data.
const seed = buildSeed()
beforeEach(() => setState(buildSeed()))

describe('saveProduct', () => {
  const formRows = (variants) => variants.map((v) => ({
    id: v.id, branchId: v.branchId, size: v.size, unitType: v.unitType, alertStock: v.alertStock, status: v.status, sku: v.sku,
  }))

  it('keeps live stock, price and branch when a stale form is saved', () => {
    const p = getState().products[0]
    const snapshot = getState().variants.filter((v) => v.productId === p.id).map((v) => ({ ...v }))
    const target = snapshot[0]
    // Meanwhile an order takes stock and a price changes elsewhere.
    setState((s) => ({ ...s, variants: s.variants.map((v) => (v.id === target.id ? { ...v, stock: v.stock - 3, price: v.price + 7 } : v)) }))
    // The stale form even tries to send old stock/price and a different branch.
    saveProduct({ ...p, name: `${p.name} (edited)` }, snapshot.map((v) => ({ ...v, branchId: 'br_cf' })))
    const after = getState().variants.find((v) => v.id === target.id)
    expect(after.stock).toBe(target.stock - 3)
    expect(after.price).toBe(target.price + 7)
    expect(after.branchId).toBe(target.branchId)
    expect(getState().products.find((x) => x.id === p.id).name).toBe(`${p.name} (edited)`)
  })

  it('does not bring back a variant deleted elsewhere', () => {
    const p = getState().products[1]
    const vs = getState().variants.filter((v) => v.productId === p.id)
    setState((s) => ({ ...s, variants: s.variants.filter((v) => v.id !== vs[0].id) }))
    saveProduct({ ...p }, formRows(vs))
    const now = getState().variants.filter((v) => v.productId === p.id)
    expect(now.map((v) => v.id)).not.toContain(vs[0].id)
    expect(now).toHaveLength(vs.length - 1)
  })

  it('adds a new variant with its initial stock and a stock-in movement', () => {
    const p = getState().products[0]
    const existing = getState().variants.filter((v) => v.productId === p.id)
    saveProduct({ ...p }, [...formRows(existing), { branchId: existing[0].branchId, size: '9 L', unitType: 'Can', alertStock: 2, status: 'Active', sku: 'NEW-9L', price: 900, mrp: 1000, stock: 12 }])
    const added = getState().variants.find((v) => v.sku === 'NEW-9L')
    expect(added).toMatchObject({ stock: 12, price: 900, productId: p.id })
    expect(getState().stockMovements.find((m) => m.variantId === added.id)).toMatchObject({ type: 'Stock In', qty: 12 })
  })
})

describe('saving', () => {
  afterEach(() => vi.useRealTimers())
  it('writes changes to storage shortly after they are made', () => {
    vi.useFakeTimers()
    localStorage.clear()
    setState((s) => ({ ...s, products: [{ ...s.products[0], name: 'SAVED' }, ...s.products.slice(1)] }))
    vi.advanceTimersByTime(200) // the store saves 120 ms after a change
    const saved = JSON.parse(localStorage.getItem('reshmam-admin-v1'))
    expect(saved.products[0].name).toBe('SAVED')
    expect(saved.meta.version).toBe(SEED_VERSION)
  })
})

describe('migrate (saved data upgrades)', () => {
  it('passes current data through unchanged', () => {
    expect(migrate(seed)).toBe(seed)
  })

  it('upgrades version 2 data and recomputes order tax after discount', () => {
    const v2 = { ...seed, meta: { ...seed.meta, version: 2 }, products: [{ ...seed.products[0], name: 'KEEP-ME' }, ...seed.products.slice(1)], orders: seed.orders.map((o) => ({ ...o, tax: 999999 })) }
    const up = migrate(v2)
    expect(up.meta.version).toBe(SEED_VERSION)
    expect(up.products[0].name).toBe('KEEP-ME')
    expect(up.orders.every((o) => o.tax === orderGst(o))).toBe(true)
    expect(Array.isArray(up.enquiry)).toBe(true)
    expect(Array.isArray(up.storyVideos)).toBe(true)
    expect(Array.isArray(up.marketplaces)).toBe(true)
  })

  it.each([
    ['newer than this code', { ...seed, meta: { version: 99 } }],
    ['without a version', { ...seed, meta: {} }],
    ['missing collections', { meta: { version: SEED_VERSION } }],
    ['with a damaged collection', { ...seed, orders: 'not a list' }],
  ])('refuses data %s', (_label, data) => {
    expect(migrate(data)).toBeNull()
  })
})

describe('enquiry status updates', () => {
  it('updates enquiry status and notes in the store', () => {
    setState((s) => ({
      ...s,
      enquiry: [{ id: 'enq_1', name: 'Asha', email: 'asha@example.com', subject: 'general', message: 'Need pricing', status: 'New', notes: '' }],
    }))
    updateItem('enquiry', 'enq_1', { status: 'In Progress', notes: 'Called customer' })
    expect(getState().enquiry[0]).toMatchObject({ id: 'enq_1', status: 'In Progress', notes: 'Called customer' })
  })
})

describe('banners and storyVideos CRUD', () => {
  it('creates, updates, and deletes hero slides and story videos', () => {
    const slide = createItem('banners', { mediaType: 'video', title: 'Chekku Video', videoUrl: 'https://example.com/hero.mp4', position: 'Home – Hero', order: 2, status: 'Active' }, 'bn')
    expect(getState().banners.some((b) => b.id === slide.id && b.mediaType === 'video')).toBe(true)
    updateItem('banners', slide.id, { status: 'Inactive' })
    expect(getState().banners.find((b) => b.id === slide.id).status).toBe('Inactive')
    removeItem('banners', slide.id)
    expect(getState().banners.some((b) => b.id === slide.id)).toBe(false)

    const sv = createItem('storyVideos', { slot: 'story-process', title: 'Cold Press Craft', videoUrl: 'https://example.com/story.mp4', order: 2, status: 'Active' }, 'sv')
    expect(getState().storyVideos.some((v) => v.id === sv.id && v.slot === 'story-process')).toBe(true)
    updateItem('storyVideos', sv.id, { title: 'Updated Craft' })
    expect(getState().storyVideos.find((v) => v.id === sv.id).title).toBe('Updated Craft')
    removeItem('storyVideos', sv.id)
    expect(getState().storyVideos.some((v) => v.id === sv.id)).toBe(false)

    const mk = createItem('marketplaces', { name: 'Blinkit', url: 'https://blinkit.com', logo: 'https://example.com/logo.png', order: 5, status: 'Active' }, 'mk')
    expect(getState().marketplaces.some((m) => m.id === mk.id && m.name === 'Blinkit')).toBe(true)
    updateItem('marketplaces', mk.id, { url: 'https://blinkit.com/reshmam' })
    expect(getState().marketplaces.find((m) => m.id === mk.id).url).toBe('https://blinkit.com/reshmam')
    removeItem('marketplaces', mk.id)
    expect(getState().marketplaces.some((m) => m.id === mk.id)).toBe(false)
  })
})
