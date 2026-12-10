import './globals.css'
import { Providers } from './providers'
import { Inter, Bebas_Neue, Dancing_Script } from 'next/font/google'
import ChatGate from '@/components/nz/chat-gate'
import MusicGate from '@/components/nz/music-gate'
import ThemeToggle from '@/components/nz/theme-toggle'
import AiDesigner from '@/components/nz/ai-designer'

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' })
const bebas = Bebas_Neue({ subsets: ['latin'], weight: '400', display: 'swap', variable: '--font-bebas' })
const dancing = Dancing_Script({ subsets: ['latin'], display: 'swap', variable: '--font-dancing' })

export const metadata = {
  title: 'Grand City Dept. — Premium Custom Apparel & DTF Printing · St. Louis',
  description: 'Premium custom apparel and DTF printing in St. Louis, Missouri. Design t-shirts, canvas tote bags, and canvas wallets with our live designer studio and get an instant quote.',
  // Explicit icons block so browsers pick up the new /icon.png with a cache-busting
  // query and refresh the tab favicon (Chrome, Safari, Firefox mobile + desktop).
  icons: {
    icon: [{ url: '/icon.png?v=3', type: 'image/png', sizes: '512x512' }],
    apple: [{ url: '/apple-icon.png?v=3', type: 'image/png', sizes: '180x180' }],
    shortcut: [{ url: '/icon.png?v=3' }],
  },
}

export default function RootLayout({ children }) {
  return (
    <html lang="en" translate="no" data-theme="nike" className={`notranslate ${inter.variable} ${bebas.variable} ${dancing.variable}`}>
      <head>
        <meta name="google" content="notranslate" />
        {/* Apply saved theme BEFORE hydration to prevent flash of default theme.
            Default is the new Nike Premium light theme.
            Existing users who explicitly picked purple keep purple.
            A stored value of 'default'/'maroon'/'dark' reverts to the legacy dark maroon look. */}
        <script dangerouslySetInnerHTML={{__html:`
          (function(){
            try {
              var t = localStorage.getItem('nz_theme_v1')
              if (!t) t = 'nike'
              if (t === 'purple' || t === 'nike') {
                document.documentElement.setAttribute('data-theme', t)
              } else if (t === 'maroon' || t === 'dark' || t === 'default') {
                document.documentElement.removeAttribute('data-theme')
              } else {
                document.documentElement.setAttribute('data-theme', 'nike')
              }
            } catch(_) {
              document.documentElement.setAttribute('data-theme','nike')
            }
          })();
        `}}/>
        <script dangerouslySetInnerHTML={{__html:`
          (function(){
            // Suppress harmless async DOM errors from browser extensions (Google Translate, Grammarly, etc.)
            // and Emergent's PerformanceServerTiming DataCloneError.
            var suppress = function(e){
              try {
                var msg = (e && (e.message || (e.reason && e.reason.message) || '')) + ''
                var name = (e && e.error && e.error.name) || (e && e.reason && e.reason.name) || ''
                if (name === 'NotFoundError' && msg.indexOf('removeChild') !== -1) { e.stopImmediatePropagation(); e.preventDefault(); return false }
                if (name === 'NotFoundError' && msg.indexOf('insertBefore') !== -1) { e.stopImmediatePropagation(); e.preventDefault(); return false }
                if (name === 'DataCloneError' && msg.indexOf('PerformanceServerTiming') !== -1) { e.stopImmediatePropagation(); e.preventDefault(); return false }
              } catch(_) {}
            }
            window.addEventListener('error', suppress, true)
            window.addEventListener('unhandledrejection', suppress, true)

            // Harden Node.prototype.removeChild against extension-triggered NotFoundError
            var _rc = Node.prototype.removeChild
            Node.prototype.removeChild = function(child){
              if (child && child.parentNode !== this) {
                try { if (child.parentNode) return child.parentNode.removeChild(child) } catch(_){}
                return child
              }
              return _rc.apply(this, arguments)
            }
            var _ib = Node.prototype.insertBefore
            Node.prototype.insertBefore = function(newNode, referenceNode){
              if (referenceNode && referenceNode.parentNode !== this) {
                try { return this.appendChild(newNode) } catch(_){ return newNode }
              }
              return _ib.apply(this, arguments)
            }
          })();
        `}} />
      </head>
      <body className="font-sans antialiased bg-white text-neutral-900" suppressHydrationWarning>
        <Providers>{children}</Providers>
        <ChatGate/>
        <MusicGate/>
        <ThemeToggle/>
        <AiDesigner/>
      </body>
    </html>
  )
}
