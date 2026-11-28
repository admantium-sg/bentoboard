import { redirect } from 'next/navigation'

import { Landing } from '@/components/layout/Landing'

export default function Home() {
  if (process.env.BENTOBOARD_MODE === 'gitlab') return <Landing />
  redirect('/inbox')
}
