'use client'
import { useMemo, useState } from 'react'
import { Film, Pencil, Trash2, Upload } from 'lucide-react'
import { Badge, Button, Card, IconButton, StatusBadge, Toggle, useConfirm, useToast } from '@admin/_components/ui'
import { logActivity, removeItem, updateItem, useDb } from '@admin/_lib/store'
import StoryVideoModal, { STORY_VIDEO_SLOTS } from './StoryVideoModal'

export default function StoryVideosTab({ canManage }) {
  const db = useDb()
  const toast = useToast()
  const confirm = useConfirm()
  const [modalState, setModalState] = useState(null)

  const slotEntries = useMemo(() => {
    const list = Array.isArray(db.storyVideos) ? db.storyVideos : []
    return STORY_VIDEO_SLOTS.map((meta, idx) => {
      const matches = list.filter((v) => v.slot === meta.slot || (!v.slot && Number(v.order) === idx + 1))
      const chosen = matches.find((v) => (v.status || 'Active') === 'Active') || matches[0] || null
      return { meta, video: chosen }
    })
  }, [db.storyVideos])

  const configuredCount = slotEntries.filter((e) => e.video).length

  const toggle = (v, meta) => {
    const next = (v.status || 'Active') === 'Active' ? 'Inactive' : 'Active'
    updateItem('storyVideos', v.id, { status: next })
    logActivity('marketing', `Video (${meta.label}) ${next === 'Active' ? 'activated' : 'hidden'}`)
    toast.success(`${meta.label} video ${next === 'Active' ? 'is now live' : 'hidden'}`)
  }

  const onDelete = async (v, meta) => {
    if (!(await confirm({ title: `Remove ${meta.label} video?`, message: 'The website will revert to the default placeholder.', confirmText: 'Delete', danger: true }))) return
    removeItem('storyVideos', v.id)
    logActivity('marketing', `Video deleted for ${meta.label}`)
    toast.success(`${meta.label} video deleted`)
  }

  return (
    <>
      <Card bodyClassName="p-0">
        <div className="border-b border-line p-4">
          <p className="text-sm font-medium text-ink">{configuredCount} of 3 Our Story videos uploaded</p>
          <p className="text-xs text-muted">
            Select any slot below to upload, replace, hide, or delete its video.
          </p>
        </div>

        <ul className="grid gap-4 p-4 lg:grid-cols-3">
          {slotEntries.map(({ meta, video }, idx) => (
            <li key={meta.slot} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-white">
              <div className="flex items-center justify-between gap-2 border-b border-line bg-surface/60 px-4 py-3">
                <div className="min-w-0">
                  <Badge tone="primary">Video {idx + 1}</Badge>
                  <p className="mt-1 truncate text-sm font-semibold text-ink">{meta.label}</p>
                </div>
                {video && <StatusBadge status={video.status || 'Active'} />}
              </div>

              {video ? (
                <>
                  <div className="relative aspect-video bg-black">
                    <video
                      src={video.videoUrl}
                      poster={video.posterUrl || undefined}
                      controls
                      playsInline
                      preload="metadata"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-4 text-sm">
                    <p className="text-xs text-muted">{meta.hint}</p>
                    {canManage && (
                      <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3">
                        <Toggle
                          size="sm"
                          checked={(video.status || 'Active') === 'Active'}
                          onChange={() => toggle(video, meta)}
                          label={(video.status || 'Active') === 'Active' ? 'Live' : 'Hidden'}
                        />
                        <div className="flex gap-1">
                          <IconButton
                            icon={Pencil}
                            label={`Replace ${meta.label} video`}
                            size="sm"
                            variant="primary"
                            onClick={() => setModalState({ video, defaultSlot: meta.slot })}
                          />
                          <IconButton
                            icon={Trash2}
                            label={`Delete ${meta.label} video`}
                            size="sm"
                            variant="danger"
                            onClick={() => onDelete(video, meta)}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-primary">
                    <Film className="h-6 w-6" aria-hidden />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-ink">No video uploaded</p>
                    <p className="mt-1 text-xs text-muted">{meta.hint}</p>
                  </div>
                  {canManage && (
                    <Button
                      size="sm"
                      variant="outline"
                      icon={Upload}
                      onClick={() => setModalState({ video: null, defaultSlot: meta.slot })}
                    >
                      Upload Video
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>

      {modalState && (
        <StoryVideoModal
          key={modalState.video?.id || `new-${modalState.defaultSlot}`}
          open
          video={modalState.video}
          defaultSlot={modalState.defaultSlot}
          onClose={() => setModalState(null)}
        />
      )}
    </>
  )
}
