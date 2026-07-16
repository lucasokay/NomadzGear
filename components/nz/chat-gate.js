'use client'
import { usePathname } from 'next/navigation'
import ChatWidget from '@/components/nz/chat-widget'

export default function ChatGate() {
  const pathname = usePathname() || ''
  if (pathname.startsWith('/admin')) return null
  return <ChatWidget/>
}
