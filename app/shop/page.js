import ShopClient from './shop-client'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Pre-Designed Shirts | Nomadz Gear',
  description: 'Professionally printed apparel. Choose your favorite design, select your color and size, and we\'ll print it for you.',
}

export default function Page() {
  return <ShopClient />
}
