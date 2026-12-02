'use client'
import { useState } from 'react'
import { Button, Field, Modal, Select, VideoUploader, useToast } from '@admin/_components/ui'
import { createItem, getState, logActivity, updateItem } from '@admin/_lib/store'

export const STORY_VIDEO_SLOTS = [
  {
    slot: 'home-story',
    order: 1,
    label: 'Home Page – Our Story',
    hint: 'Plays in the Our Story section on the Home page',
  },
  {
    slot: 'story-process',
    order: 2,
    label: 'Our Story Page – Our Process',
    hint: 'Plays in the "Our Process" section on /our-story',
  },
  {
    slot: 'story-main',
    order: 3,
    label: 'Our Story Page – Our Story',
    hint: 'Plays in the "Our Story" section on /our-story',
  },
]

const slotMeta = (slot) => STORY_VIDEO_SLOTS.find((s) => s.slot === slot) || STORY_VIDEO_SLOTS[0]

/** Simple video-only upload modal for a selected Our Story slot. */
export default function StoryVideoModal({ open, onClose, video, defaultSlot = 'home-story' }) {
  const toast = useToast()
  const slot = video?.slot || defaultSlot
  const meta = slotMeta(slot)

  const [videoUrl, setVideoUrl] = useState(video?.videoUrl || '')
  const [status, setStatus] = useState(video?.status || 'Active')
  const [videoError, setVideoError] = useState('')

  const handleSave = (e) => {
    e.preventDefault()
    if (!videoUrl) {
      setVideoError('Please upload an MP4 or WebM video')
      return
    }
    const data = {
      slot: meta.slot,
      order: meta.order,
      title: video?.title || meta.label,
      description: video?.description || '',
      videoUrl,
      posterUrl: video?.posterUrl || '',
      status,
    }
    const existingInSlot = (getState().storyVideos || []).find((x) => x.slot === meta.slot && x.id !== video?.id)
    if (existingInSlot && status === 'Active') {
      updateItem('storyVideos', existingInSlot.id, { status: 'Inactive' })
    }
    if (video) {
      updateItem('storyVideos', video.id, data)
    } else {
      createItem('storyVideos', data, 'sv')
    }
    logActivity('marketing', `Video ${video ? 'updated' : 'uploaded'} for ${meta.label}`)
    toast.success(`${meta.label} video saved`)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={meta.label}
      subtitle={meta.hint}
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="story-video-form">
            {video ? 'Save Video' : 'Upload & Save'}
          </Button>
        </>
      }
    >
      <form id="story-video-form" onSubmit={handleSave} className="space-y-4">
        <div>
          <p className="label">
            Video File (MP4 / WebM) <span className="text-red-500">*</span>
          </p>
          <VideoUploader
            storagePath="storyVideos"
            value={videoUrl}
            onChange={(url) => {
              setVideoUrl(url)
              if (url) setVideoError('')
            }}
            onError={(m) => toast.error(m)}
          />
          {videoError && <p role="alert" className="mt-1 text-xs text-red-600">{videoError}</p>}
        </div>

        <Field label="Status" htmlFor="sv-status">
          <Select id="sv-status" value={status} onChange={(e) => setStatus(e.target.value)} options={['Active', 'Inactive']} />
        </Field>
      </form>
    </Modal>
  )
}
