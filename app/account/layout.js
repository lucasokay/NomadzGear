// Same noindex guard for /account and /checkout — never indexed.
export const metadata = {
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
}
export default function AccountLayout({ children }) { return children }
