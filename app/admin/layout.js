// Applies noindex + nofollow headers/metadata to all admin routes so search
// engines never index the admin console (even if a link accidentally leaks).
export const metadata = {
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
}

export default function AdminSubtreeLayout({ children }) {
  return children
}
