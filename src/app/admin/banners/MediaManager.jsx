'use client'
import { useMemo, useState } from 'react'
import { ExternalLink, Film, Image as ImageIcon, PlayCircle } from 'lucide-react'
import { PageHeader, Segmented, StatCard } from '@admin/_components/ui'
import { useAuth } from '@admin/_lib/auth'
import { num } from '@admin/_lib/format'
import { useDb } from '@admin/_lib/store'
import BannersTab from '@admin/marketing/BannersTab'
import StoryVideosTab from './StoryVideosTab'

export default function MediaManager() {
  const db = useDb()
  const { can } = useAuth()
  const canManage = can('marketing', 'manage')
  const [tab, setTab] = useState('banners')

  const stats = useMemo(() => {
    const banners = db.banners || []
    const liveBanners = banners.filter((b) => b.status === 'Active' && (b.position || 'Home – Hero') === 'Home – Hero').length
    const storyVideos = db.storyVideos || []
    const liveVideos = storyVideos.filter((v) => (v.status || 'Active') === 'Active').length
    return {
      totalBanners: banners.length,
      liveBanners: Math.min(1, liveBanners),
      totalVideos: Math.min(3, storyVideos.length),
      liveVideos: Math.min(3, liveVideos),
    }
  }, [db.banners, db.storyVideos])

  return (
    <>
      <PageHeader
        title="Banners & Videos"
        subtitle="Upload 1 Home Hero Banner image and up to 3 Our Story videos (Home page + Our Process + Our Story)."
        breadcrumbs={[{ label: 'Banners & Videos' }]}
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
            <a
              href="/our-story"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-sm font-medium text-ink transition hover:bg-surface"
            >
              <ExternalLink className="h-4 w-4" aria-hidden />
              View Our Story
            </a>
          </>
        }
      />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Saved Hero Banners" value={num(stats.totalBanners)} icon={ImageIcon} hint="1 active shown on Home" />
        <StatCard label="Live Hero Banner" value={`${num(stats.liveBanners)} / 1`} icon={PlayCircle} tone="green" hint="Home page top banner" />
        <StatCard label="Our Story Videos" value={`${num(stats.totalVideos)} / 3`} icon={Film} tone="blue" hint="Home + Process + Story" />
        <StatCard label="Live Story Videos" value={`${num(stats.liveVideos)} / 3`} icon={PlayCircle} tone="purple" hint="Visible on storefront" />
      </div>

      <div className="mb-4">
        <Segmented
          size="md"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'banners', label: `1. Home Hero Banner (${stats.liveBanners}/1 live)` },
            { value: 'storyVideos', label: `2. Our Story Videos (${stats.totalVideos}/3)` },
          ]}
        />
      </div>

      {tab === 'banners' ? <BannersTab canManage={canManage} /> : <StoryVideosTab canManage={canManage} />}
    </>
  )
}
