import './globals.css'
import { Providers } from './providers'
import { Inter } from 'next/font/google'
import ChatGate from '@/components/nz/chat-gate'
import MusicGate from '@/components/nz/music-gate'

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' })

export const metadata = {
  title: 'Nomadz Gear — Premium Custom Apparel & DTF Printing · St. Louis',
  description: 'Premium custom apparel and DTF printing in St. Louis, Missouri. Design t-shirts, canvas tote bags, and canvas wallets with our live designer studio and get an instant quote.',
}

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`dark ${inter.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{__html:'window.addEventListener("error",function(e){if(e.error instanceof DOMException&&e.error.name==="DataCloneError"&&e.message&&e.message.includes("PerformanceServerTiming")){e.stopImmediatePropagation();e.preventDefault()}},true);'}} />
      </head>
      <body className="font-sans antialiased bg-[#08080a] text-white">
        <Providers>{children}</Providers>
        <ChatGate/>
        <MusicGate/>
      </body>
    </html>
  )
}
