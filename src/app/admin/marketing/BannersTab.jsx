import { useMemo, useState } from 'react'
import { ExternalLink, Image as ImageIcon, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button, Card, EmptyState, IconButton, StatusBadge, Toggle, useConfirm, useToast } from '@admin/_components/ui'
import { logActivity, removeItem, updateItem, useDb } from '@admin/_lib/store'
import { num } from '@admin/_lib/format'
import BannerFormModal from './BannerFormModal'

export default function BannersTab({ canManage }) {
  const db = useDb()
  const toast = useToast()
  const confirm = useConfirm()
  const [editing, setEditing] = useState(undefined)

  const rows = useMemo(
    () =>
      (db.banners || [])
        .filter((b) => !b.position || b.position === 'Home – Hero')
        .sort((a, b) => (a.status === 'Active' ? -1 : 1) - (b.status === 'Active' ? -1 : 1) || (Number(a.order) || 1) - (Number(b.order) || 1)),
    [db.banners],
  )

  const toggle = (b) => {
    const next = b.status === 'Active' ? 'Inactive' : 'Active'
    updateItem('banners', b.id, { status: next })
    if (next === 'Active') {
      rows
        .filter((other) => other.id !== b.id && other.status === 'Active')
        .forEach((other) => updateItem('banners', other.id, { status: 'Inactive' }))
    }
    logActivity('marketing', `Home hero banner ${next === 'Active' ? 'activated' : 'hidden'}`)
    toast.success(`Banner ${next === 'Active' ? 'is now live on Home page' : 'hidden from Home page'}`)
  }

  const onDelete = async (b) => {
    if (!(await confirm({ title: 'Delete banner?', message: 'Remove this banner? This cannot be undone.', confirmText: 'Delete', danger: true }))) return
    removeItem('banners', b.id)
    logActivity('marketing', 'Home hero banner deleted')
    toast.success('Banner deleted')
  }

  return (
    <>
      <Card bodyClassName="p-0">
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-medium text-ink">
              {num(rows.length)} saved hero banner{rows.length === 1 ? '' : 's'}
            </p>
            <p className="text-xs text-muted">Upload 1 banner image. The Active banner is shown in the Home page hero section.</p>
          </div>
          {canManage && (
            <div className="sm:ml-auto">
              <Button icon={Plus} size="sm" className="h-9" onClick={() => setEditing(null)}>
                Add Banner
              </Button>
            </div>
          )}
        </div>
        {rows.length ? (
          <ul className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((b) => (
              <li key={b.id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-white">
                <div className="relative aspect-[16/7] overflow-hidden bg-surface">
                  {b.image && <img src={b.image} alt={b.title || 'Hero banner'} className="h-full w-full object-cover" loading="lazy" />}
                  <span className="absolute left-3 bottom-3">
                    <StatusBadge status={b.status || 'Active'} className="bg-white" />
                  </span>
                </div>
                <div className="flex flex-1 flex-col gap-2 p-4 text-sm">
                  <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span className="truncate font-mono">{b.link || '/products'}</span>
                  </p>
                  {canManage && (
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3">
                      <Toggle size="sm" checked={b.status === 'Active'} onChange={() => toggle(b)} label={b.status === 'Active' ? 'Live' : 'Hidden'} />
                      <div className="flex gap-1">
                        <IconButton icon={Pencil} label="Edit banner" size="sm" variant="primary" onClick={() => setEditing(b)} />
                        <IconButton icon={Trash2} label="Delete banner" size="sm" variant="danger" onClick={() => onDelete(b)} />
                      </div>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={ImageIcon}
            title="No hero banner uploaded yet"
            text="Upload 1 banner image to display in the Home page hero section."
            action={
              canManage && (
                <Button icon={Plus} onClick={() => setEditing(null)}>
                  Add Banner
                </Button>
              )
            }
          />
        )}
      </Card>
      {editing !== undefined && <BannerFormModal key={editing?.id || 'new'} open banner={editing} onClose={() => setEditing(undefined)} />}
    </>
  )
}
