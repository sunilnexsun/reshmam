import type { Metadata } from 'next'
import MediaManager from './MediaManager'

export const instant = false

export const metadata: Metadata = { title: 'Banners & Videos' }

export default function Page() {
  return <MediaManager />
}
