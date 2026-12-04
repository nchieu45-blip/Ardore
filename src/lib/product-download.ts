const PRODUCT_OBJECT_MARKERS = [
  '/storage/v1/object/public/products/',
  '/storage/v1/object/sign/products/',
  '/storage/v1/object/authenticated/products/',
]

export function getProductObjectPath(fileUrl: string | null, creatorId: string): string | null {
  if (!fileUrl) return null
  try {
    return parseProductObjectPath(fileUrl, creatorId)
  } catch {
    return null
  }
}

function parseProductObjectPath(fileUrl: string, creatorId: string): string | null {
  const url = new URL(fileUrl)
  const marker = PRODUCT_OBJECT_MARKERS.find((candidate) => url.pathname.startsWith(candidate))
  if (!marker) return null
  const encodedPath = url.pathname.slice(marker.length)
  if (!encodedPath) return null

  const objectPath = decodeURIComponent(encodedPath)
  const segments = objectPath.split('/')
  // A product reference is coach-editable content, not authority to access a
  // different coach's private files. Bind the signed object to this product's
  // creator, and reject path syntax that the storage HTTP client can normalize.
  if (segments.length < 2 || segments[0] !== creatorId) return null
  if (segments.some(segment => !segment || segment === '.' || segment === '..')) return null
  if (/[\\?#\u0000-\u001F\u007F]/.test(objectPath) || /%[\da-f]{2}/i.test(objectPath)) return null
  return objectPath
}
