import type { Metadata } from 'next'
import MarketplaceList from './MarketplaceList'

export const instant = false

export const metadata: Metadata = { title: 'Marketplaces' }

export default function Page() {
  return <MarketplaceList />
}
