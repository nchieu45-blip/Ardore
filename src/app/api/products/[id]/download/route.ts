import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { isLaunchPaused } from '@/lib/launch-pause'
import { VALID_PURCHASE_STATUS } from '@/lib/purchases'
import { getProductObjectPath } from '@/lib/product-download'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: productId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Nicht angemeldet' }, { status: 401 })

  const allowTestDownloads = !isLaunchPaused()
  const { data: purchase } = await supabase
    .from('purchases')
    .select('id')
    .eq('buyer_id', user.id)
    .eq('product_id', productId)
    .eq('payment_status', VALID_PURCHASE_STATUS)
    .in('stripe_livemode', allowTestDownloads ? [true, false] : [true])
    .limit(1)
    .maybeSingle()

  if (!purchase) {
    return NextResponse.json({ error: 'Datei nicht verfügbar' }, { status: 404 })
  }

  const service = await createServiceClient()
  const { data: product } = await service
    .from('products')
    .select('file_url, creator_id')
    .eq('id', productId)
    .maybeSingle()
  if (!product?.file_url) {
    return NextResponse.json({ error: 'Datei nicht verfügbar' }, { status: 404 })
  }

  const objectPath = getProductObjectPath(product.file_url, product.creator_id)
  if (!objectPath) {
    return NextResponse.json({ error: 'Ungültiger Dateipfad' }, { status: 500 })
  }

  const { data, error } = await service.storage.from('products').createSignedUrl(objectPath, 60, allowTestDownloads ? { download: true } : undefined)
  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: 'Download konnte nicht erstellt werden' }, { status: 500 })
  }

  return NextResponse.redirect(data.signedUrl)
}
