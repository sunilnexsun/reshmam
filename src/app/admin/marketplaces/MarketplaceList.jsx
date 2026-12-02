'use client'
import { useMemo, useState } from 'react'
import { CheckCircle2, Clock, ExternalLink, Link2, Pencil, Plus, ShoppingBag, Sparkles, Trash2 } from 'lucide-react'
import { Badge, Button, Card, EmptyState, FilterSelect, IconButton, PageHeader, SearchInput, StatCard, StatusBadge, Toggle, useConfirm, useToast } from '@admin/_components/ui'
import { useAuth } from '@admin/_lib/auth'
import { num } from '@admin/_lib/format'
import { DEFAULT_MARKETPLACES } from '@admin/_lib/seed'
import { createItem, logActivity, removeItem, updateItem, useDb } from '@admin/_lib/store'
import MarketplaceModal from './MarketplaceModal'

export default function MarketplaceList() {
  const db = useDb()
  const toast = useToast()
  const confirm = useConfirm()
  const { can } = useAuth()
  const canManage = can('marketing', 'manage')

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [editing, setEditing] = useState(undefined)

  const marketplaces = useMemo(
    () => [...(db.marketplaces || [])].sort((a, b) => (Number(a.order) || 99) - (Number(b.order) || 99)),
    [db.marketplaces],
  )

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase()
    return marketplaces.filter((m) => {
      const status = m.status || 'Active'
      const matchStatus = statusFilter === 'all' || status === statusFilter
      const matchSearch =
        !s ||
        m.name?.toLowerCase().includes(s) ||
        m.label?.toLowerCase().includes(s) ||
        m.url?.toLowerCase().includes(s)
      return matchStatus && matchSearch
    })
  }, [marketplaces, search, statusFilter])

  const stats = useMemo(() => {
    const active = marketplaces.filter((m) => (m.status || 'Active') === 'Active').length
    const linked = marketplaces.filter((m) => m.url && m.url !== '#').length
    return {
      total: marketplaces.length,
      active,
      linked,
      comingSoon: marketplaces.length - linked,
    }
  }, [marketplaces])

  const toggle = (m) => {
    const next = (m.status || 'Active') === 'Active' ? 'Inactive' : 'Active'
    updateItem('marketplaces', m.id, { status: next })
    logActivity('marketing', `Marketplace ${next === 'Active' ? 'activated' : 'hidden'}: ${m.name}`)
    toast.success(`${m.name} ${next === 'Active' ? 'is now live on Home page' : 'hidden from Home page'}`)
  }

  const handleDelete = async (m) => {
    if (!(await confirm({ title: `Delete "${m.name}"?`, message: 'This marketplace card will be removed from the Home page.', confirmText: 'Delete', danger: true }))) return
    removeItem('marketplaces', m.id)
    logActivity('marketing', `Marketplace deleted: ${m.name}`)
    toast.success(`Deleted ${m.name}`)
  }

  const loadDefaults = () => {
    DEFAULT_MARKETPLACES.forEach((item) => createItem('marketplaces', item))
    logActivity('marketing', 'Loaded default marketplaces (Amazon, Zepto, Swiggy Instamart, JioMart)')
    toast.success('Loaded default 4 marketplaces — edit their links or logos anytime.')
  }

  return (
    <>
      <PageHeader
        title="Marketplaces"
        subtitle="Manage the “Shop Anywhere / Also Available On” logos and links displayed on the Home page."
        breadcrumbs={[{ label: 'Marketplaces' }]}
        actions={
          <>
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-sm font-medium text-ink transition hover:bg-surface"
            >
              <ExternalLink className="h-4 w-4" aria-hidden />
              View Home
            </a>
            {canManage && marketplaces.length === 0 && (
              <Button variant="outline" icon={Sparkles} onClick={loadDefaults}>
                Load Default 4 Apps
              </Button>
            )}
            {canManage && (
              <Button icon={Plus} onClick={() => setEditing(null)}>
                Add Marketplace
              </Button>
            )}
          </>
        }
      />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Marketplaces" value={num(stats.total)} icon={ShoppingBag} hint="Stored in Firestore" />
        <StatCard label="Active" value={num(stats.active)} icon={CheckCircle2} tone="green" hint="Shown on Home page" />
        <StatCard label="With Live Link" value={num(stats.linked)} icon={Link2} tone="blue" hint="Clickable store URLs" />
        <StatCard label="No Link Yet" value={num(stats.comingSoon)} icon={Clock} tone="amber" hint="Displayed without link" />
      </div>

      <Card bodyClassName="p-0">
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center">
          <SearchInput value={search} onChange={setSearch} placeholder="Search name, label or link..." className="w-full sm:max-w-xs" />
          <FilterSelect
            label="Status"
            value={statusFilter}
            onChange={setStatusFilter}
            allLabel="All Statuses"
            options={['Active', 'Inactive']}
          />
        </div>

        {filtered.length ? (
          <ul className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-4">
            {filtered.map((m) => {
              const liveUrl = m.url && m.url !== '#' ? m.url : ''
              return (
                <li key={m.id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-white">
                  <div className="flex h-28 items-center justify-center border-b border-line bg-surface/50 px-4">
                    {m.logo ? (
                      <div className="flex flex-col items-center gap-1.5">
                        <img src={m.logo} alt={m.name} className="h-8 w-auto max-w-[140px] object-contain" loading="lazy" />
                        {m.label && <span className="text-sm font-bold leading-none text-ink">{m.label}</span>}
                      </div>
                    ) : (
                      <span className="flex items-center gap-2 font-serif text-lg font-bold text-primary">
                        <ShoppingBag className="h-5 w-5" aria-hidden />
                        {m.name}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-4 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-semibold text-ink">{m.name}</p>
                      <StatusBadge status={m.status || 'Active'} />
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="primary">Order {m.order ?? 1}</Badge>
                      <Badge tone={liveUrl ? 'blue' : 'gray'}>{liveUrl ? 'Linked' : 'No link'}</Badge>
                    </div>
                    {liveUrl ? (
                      <a
                        href={liveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-w-0 items-center gap-1 text-xs text-primary hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span className="truncate font-mono">{liveUrl}</span>
                      </a>
                    ) : (
                      <p className="text-xs text-muted">No URL set — displays as tile without link</p>
                    )}
                    {canManage && (
                      <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3">
                        <Toggle
                          size="sm"
                          checked={(m.status || 'Active') === 'Active'}
                          onChange={() => toggle(m)}
                          label={(m.status || 'Active') === 'Active' ? 'Live' : 'Hidden'}
                        />
                        <div className="flex gap-1">
                          <IconButton icon={Pencil} label={`Edit ${m.name}`} size="sm" variant="primary" onClick={() => setEditing(m)} />
                          <IconButton icon={Trash2} label={`Delete ${m.name}`} size="sm" variant="danger" onClick={() => handleDelete(m)} />
                        </div>
                      </div>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <EmptyState
            icon={ShoppingBag}
            title={marketplaces.length ? 'No marketplaces match' : 'No marketplaces added yet'}
            text={
              marketplaces.length
                ? 'Try adjusting your search or status filter.'
                : 'Add your marketplace apps (Amazon, Zepto, Swiggy Instamart, JioMart, etc.) or load the default 4 apps to customize them.'
            }
            action={
              canManage && !marketplaces.length ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" icon={Sparkles} onClick={loadDefaults}>
                    Load Default 4 Apps
                  </Button>
                  <Button icon={Plus} onClick={() => setEditing(null)}>
                    Add Marketplace
                  </Button>
                </div>
              ) : null
            }
          />
        )}
      </Card>

      {editing !== undefined && (
        <MarketplaceModal key={editing?.id || 'new'} open marketplace={editing} onClose={() => setEditing(undefined)} />
      )}
    </>
  )
}
