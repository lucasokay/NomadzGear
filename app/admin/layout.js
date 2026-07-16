// Admin routes (dashboard, orders, designs, settings) use their own shell.
// Login page is standalone and does NOT go through this layout.
export default function AdminSectionLayout({ children }) {
  return children
}
