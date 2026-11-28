import { redirect } from 'next/navigation'

import { Landing } from '@/components/layout/Landing'

export const dynamic = 'force-dynamic'

export default function Home() {
  if (process.env.BENTOBOARD_MODE === 'gitlab') return <Landing />
  redirect('/inbox')
}
