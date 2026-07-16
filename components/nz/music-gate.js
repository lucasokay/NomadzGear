'use client'
import { usePathname } from 'next/navigation'
import MusicWidget from './music-widget'

export default function MusicGate() {
  const pathname = usePathname() || ''
  // Skip on admin pages so the music doesn't interfere with focus work.
  if (pathname.startsWith('/admin')) return null
  return <MusicWidget/>
}
