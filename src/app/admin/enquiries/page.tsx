import type { Metadata } from 'next'
import EnquiryList from './EnquiryList'

export const instant = false

export const metadata: Metadata = { title: 'Enquiries' }

export default function Page() {
  return <EnquiryList />
}
