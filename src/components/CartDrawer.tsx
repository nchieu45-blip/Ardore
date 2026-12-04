'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { X, Trash2, ShoppingCart, ArrowRight, Package, Tag, Loader2, CheckCircle2, AlertCircle, Sparkles } from 'lucide-react'
import {
  subscribeCart, subscribeCartOpen, removeFromCart, clearCart, type CartItem,
  removePurchasedFromCart, MAX_CART_ITEMS, MIXED_CART_MESSAGE,
} from '@/lib/cart'
import { formatCurrency } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'

const TYPE_LABELS: Record<string, string> = {
  pdf: 'PDF', video: 'Video', course: 'Kurs', image: 'Bild',
}

interface DiscountResult {
  id: string
  code: string | null
  type: 'percent' | 'fixed'
  value: number
  applies_to: string
  savingsCents: number
}

export default function CartDrawer({ digitalPurchasesOpen }: { digitalPurchasesOpen: boolean }) {
  const [open,              setOpen]              = useState(false)
  const [items,             setItems]             = useState<CartItem[]>([])
  const [loading,           setLoading]           = useState(false)
  const [voucher,           setVoucher]           = useState('')
  const [codeDiscount,      setCodeDiscount]      = useState<DiscountResult | null>(null)
  const [autoDiscount,      setAutoDiscount]      = useState<DiscountResult | null>(null)
  const [discountError,     setDiscountError]     = useState('')
  const [checkoutError,     setCheckoutError]     = useState('')
  const [voucherLoading,    setVoucherLoading]    = useState(false)
  const [withdrawalConsent, setWithdrawalConsent] = useState(false)
  const drawerRef = useRef<HTMLDivElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const router = useRouter()

  useEffect(() => {
    const unsubCart = subscribeCart(setItems)
    const unsubOpen = subscribeCartOpen(() => setOpen(true))
    return () => { unsubCart(); unsubOpen() }
  }, [])

  useEffect(() => {
    if (!digitalPurchasesOpen) return
    let active = true
    let generation = 0
    async function synchronize() {
      const requestGeneration = ++generation
      try {
        const response = await fetch('/api/purchases', { cache: 'no-store' })
        if (!response.ok) return
        const data = await response.json()
        if (active && requestGeneration === generation && Array.isArray(data.ownedProductIds)) removePurchasedFromCart(data.ownedProductIds)
      } catch { /* A network failure must preserve the cart. */ }
    }
    void synchronize()
    window.addEventListener('focus', synchronize)
    const { data: { subscription } } = createClient().auth.onAuthStateChange(() => { void synchronize() })
    return () => { active = false; window.removeEventListener('focus', synchronize); subscription.unsubscribe() }
  }, [digitalPurchasesOpen])

  useEffect(() => {
    if (!open) return

    const drawer = drawerRef.current
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButtonRef.current?.focus({ preventScroll: true })

    const focusableSelector =
      'button:not([disabled]), select:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        return
      }
      if (event.key !== 'Tab' || !drawer) return

      const focusable = Array.from(drawer.querySelectorAll<HTMLElement>(focusableSelector))
        .filter(element => element.tabIndex >= 0 && element.getClientRects().length > 0)
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (!first || !last) {
        event.preventDefault()
        drawer.focus({ preventScroll: true })
        return
      }
      if (!drawer.contains(document.activeElement)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus({ preventScroll: true })
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus({ preventScroll: true })
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus({ preventScroll: true })
      }
    }

    function onFocusIn(event: FocusEvent) {
      if (drawer && event.target instanceof Node && !drawer.contains(event.target)) {
        closeButtonRef.current?.focus({ preventScroll: true })
      }
    }

    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('focusin', onFocusIn)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('focusin', onFocusIn)
      document.body.style.overflow = previousOverflow
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [open])

  // Check for automatic discounts whenever cart items change
  const checkAutoDiscount = useCallback(async (cartItems: CartItem[]) => {
    if (!digitalPurchasesOpen || cartItems.length === 0) { setAutoDiscount(null); return }
    const creatorIds = [...new Set(cartItems.map(i => i.creatorId))]
    if (creatorIds.length !== 1) { setAutoDiscount(null); return }
    const totalCents = cartItems.reduce((sum, i) => sum + Math.round(i.price * 100), 0)
    const singleProductId = cartItems.length === 1 ? cartItems[0].id : null
    const productParam = singleProductId ? `&productId=${singleProductId}` : ''
    try {
      const res = await fetch(`/api/discounts/validate?creatorId=${creatorIds[0]}&type=products&amount=${totalCents}${productParam}`)
      const d = await res.json() as { valid: boolean; discount?: DiscountResult['id'] extends string ? { id: string; code: string | null; type: 'percent' | 'fixed'; value: number; applies_to: string } : never; savingsCents?: number }
      if (d.valid && d.discount && d.discount.code === null) {
        setAutoDiscount({ ...d.discount, savingsCents: d.savingsCents ?? 0 })
      } else {
        setAutoDiscount(null)
      }
    } catch {
      setAutoDiscount(null)
    }
  }, [digitalPurchasesOpen])

  useEffect(() => {
    checkAutoDiscount(items) // eslint-disable-line react-hooks/set-state-in-effect
    // reset code discount and withdrawal consent when cart changes
    setCodeDiscount(null)
    setVoucher('')
    setDiscountError('')
    setCheckoutError('')
    setWithdrawalConsent(false)
  }, [items, checkAutoDiscount])

  async function applyVoucher() {
    const trimmed = voucher.trim().toUpperCase()
    if (!trimmed) return
    const creatorIds = [...new Set(items.map(i => i.creatorId))]
    if (creatorIds.length !== 1) {
      setDiscountError('Gutscheincode gilt nur für Käufe bei einem einzigen Coach.')
      return
    }
    const totalCents = items.reduce((sum, i) => sum + Math.round(i.price * 100), 0)
    const singleProductId = items.length === 1 ? items[0].id : null
    const productParam = singleProductId ? `&productId=${singleProductId}` : ''
    setVoucherLoading(true)
    setDiscountError('')
    try {
      const res = await fetch(`/api/discounts/validate?creatorId=${creatorIds[0]}&type=products&code=${encodeURIComponent(trimmed)}&amount=${totalCents}${productParam}`)
      const d = await res.json() as { valid: boolean; discount?: { id: string; code: string | null; type: 'percent' | 'fixed'; value: number; applies_to: string }; savingsCents?: number; error?: string }
      if (d.valid && d.discount) {
        setCodeDiscount({ ...d.discount, savingsCents: d.savingsCents ?? 0 })
        setDiscountError('')
      } else {
        setDiscountError(d.error ?? 'Ungültiger Code')
        setCodeDiscount(null)
      }
    } catch {
      setDiscountError('Netzwerkfehler beim Prüfen')
    } finally {
      setVoucherLoading(false)
    }
  }

  const effectiveDiscount = codeDiscount ?? (codeDiscount === null ? autoDiscount : null)
  const subtotalCents     = items.reduce((sum, i) => sum + Math.round(i.price * 100), 0)
  const savingsCents      = effectiveDiscount?.savingsCents ?? 0
  const totalCents        = Math.max(0, subtotalCents - savingsCents)
  const singleCreator = Boolean(items[0]?.creatorId) && items.every(item => item.creatorId === items[0]?.creatorId)
  const cartTooLarge = items.length > MAX_CART_ITEMS

  // All cart items are digital content (pdf/video/course/image).
  // The withdrawal-right checkbox is required whenever the cart is non-empty.
  const DIGITAL_TYPES     = new Set(['pdf', 'video', 'course', 'image'])
  const hasDigital        = items.some(i => DIGITAL_TYPES.has(i.type))
  const belowMinimum = totalCents > 0 && totalCents < 50
  const checkoutDisabled  = !digitalPurchasesOpen || loading || !singleCreator || cartTooLarge
    || (hasDigital && !withdrawalConsent) || belowMinimum

  async function handleCheckout() {
    if (checkoutDisabled) return
    setLoading(true)
    setCheckoutError('')
    try {
      const res = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items:             items.map(i => ({ productId: i.id })),
          discountId:        effectiveDiscount?.id ?? null,
          withdrawalConsent: withdrawalConsent,
        }),
      })
      if (res.status === 401) { setOpen(false); router.push('/login?redirect=' + encodeURIComponent(window.location.pathname)); return }
      const data: unknown = await res.json().catch(() => null)
      const result = data && typeof data === 'object'
        ? data as { url?: unknown; error?: unknown; ownedProductIds?: string[] }
        : null
      if (!res.ok) {
        if (res.status === 409 && Array.isArray(result?.ownedProductIds)) removePurchasedFromCart(result.ownedProductIds)
        setCheckoutError(typeof result?.error === 'string' && result.error.trim()
          ? result.error
          : 'Der Checkout konnte nicht gestartet werden. Bitte versuche es erneut.')
        return
      }
      if (typeof result?.url !== 'string' || !result.url.trim()) {
        setCheckoutError('Der Checkout hat keine gültige Weiterleitung zurückgegeben. Bitte versuche es erneut.')
        return
      }
      let checkoutUrl: URL
      try {
        checkoutUrl = new URL(result.url)
      } catch {
        setCheckoutError('Der Checkout hat keine gültige Weiterleitung zurückgegeben. Bitte versuche es erneut.')
        return
      }
      if (checkoutUrl.protocol !== 'https:') {
        setCheckoutError('Der Checkout hat keine gültige Weiterleitung zurückgegeben. Bitte versuche es erneut.')
        return
      }
      window.location.href = checkoutUrl.toString()
    } catch {
      setCheckoutError('Die Verbindung zum Checkout ist fehlgeschlagen. Bitte versuche es erneut.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 bg-gray-950/45 z-[59]"
          onClick={() => setOpen(false)}
        />
      )}

      <div
        ref={drawerRef}
        role="dialog"
        aria-modal={open ? true : undefined}
        aria-labelledby="cart-drawer-title"
        data-open={open}
        inert={!open}
        aria-hidden={!open}
        tabIndex={-1}
        className="cart-drawer fixed inset-y-0 right-0 z-[60] flex w-full flex-col bg-surface shadow-2xl sm:w-96"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div className="flex items-center gap-2.5">
            <ShoppingCart className="h-5 w-5 text-gray-700" />
            <span id="cart-drawer-title" className="font-semibold text-gray-900">Warenkorb</span>
            {items.length > 0 && (
              <span className="h-5 min-w-5 px-1.5 rounded-full bg-green-600 text-white text-[10px] font-bold flex items-center justify-center">
                {items.length}
              </span>
            )}
          </div>
          <button
            ref={closeButtonRef}
            onClick={() => setOpen(false)}
            aria-label="Warenkorb schließen"
            className="button-base button-tertiary icon-button text-muted"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Item list */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full py-16 px-6 text-center">
              <div className="h-16 w-16 rounded-2xl bg-gray-50 flex items-center justify-center mb-4">
                <Package className="h-7 w-7 text-gray-300" />
              </div>
              <p className="text-gray-700 font-semibold mb-1">Dein Warenkorb ist leer</p>
              <p className="text-sm text-gray-400 mb-6">Füge Produkte aus dem Marketplace hinzu.</p>
              <button onClick={() => setOpen(false)} className="button-base button-tertiary text-brand">
                Weiter einkaufen →
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-gray-50 px-5 py-2">
              {items.map(item => (
                <li key={item.id} className="py-4 flex items-start gap-3">
                  <div className="relative h-14 w-14 rounded-xl overflow-hidden flex-shrink-0 bg-gray-100 shadow-sm">
                    {item.thumbnail_url ? (
                      <Image src={item.thumbnail_url} alt={item.title} fill className="object-cover" />
                    ) : (
                      <div className="h-full w-full bg-gradient-to-br from-green-400 to-emerald-600 flex items-center justify-center">
                        <Package className="h-6 w-6 text-white/70" />
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-gray-900 line-clamp-2 leading-snug mb-0.5">{item.title}</p>
                    <p className="text-xs text-gray-400">{item.creatorName} · {TYPE_LABELS[item.type] ?? item.type}</p>
                    <p className="text-sm font-semibold tabular-nums text-brand mt-1">{formatCurrency(item.price)}</p>
                  </div>
                  <button
                    onClick={() => removeFromCart(item.id)}
                    className="button-base icon-button text-muted hover:text-red-600 hover:bg-red-50"
                    aria-label="Entfernen"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Footer */}
        {items.length > 0 && (
          <div className="max-h-[70svh] shrink-0 overflow-y-auto overscroll-contain border-t border-border px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3 bg-surface">
            {/* Auto-discount banner */}
            {autoDiscount && !codeDiscount && (
              <div className="flex items-center gap-2 text-xs text-violet-700 bg-violet-50 border border-violet-100 px-3 py-2 rounded-xl">
                <Sparkles className="h-3.5 w-3.5 flex-shrink-0" />
                <span>
                  Automatischer Rabatt angewendet:&nbsp;
                  <strong>
                    {autoDiscount.type === 'percent' ? `${autoDiscount.value} %` : formatCurrency(autoDiscount.value / 100)} Rabatt
                  </strong>
                </span>
              </div>
            )}

            {/* Voucher code input — only for single-creator carts */}
            {digitalPurchasesOpen && singleCreator && !autoDiscount && (
              <div className="space-y-1.5">
                {codeDiscount ? (
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 text-green-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Code <strong>{codeDiscount.code}</strong> angewendet</span>
                    </div>
                    <button
                      onClick={() => { setCodeDiscount(null); setVoucher('') }}
                      className="button-base button-tertiary text-sm"
                    >
                      Entfernen
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Tag className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                      <input
                        value={voucher}
                        onChange={e => { setVoucher(e.target.value.toUpperCase()); setDiscountError('') }}
                        onKeyDown={e => e.key === 'Enter' && applyVoucher()}
                        aria-label="Gutscheincode"
                        placeholder="Gutscheincode"
                        className="field-control w-full pl-9 pr-3"
                      />
                    </div>
                    <button
                      onClick={applyVoucher}
                      disabled={!voucher.trim() || voucherLoading}
                      className="button-base button-secondary px-3"
                    >
                      {voucherLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Anwenden'}
                    </button>
                  </div>
                )}
                {discountError && (
                  <div className="flex items-center gap-1.5 text-xs text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />
                    {discountError}
                  </div>
                )}
              </div>
            )}

            {/* Price breakdown */}
            {savingsCents > 0 ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-sm text-gray-500">
                  <span>Zwischensumme</span>
                  <span className="line-through text-gray-400">{formatCurrency(subtotalCents / 100)}</span>
                </div>
                <div className="flex items-center justify-between text-sm text-green-700 font-medium">
                  <span>Rabatt</span>
                  <span>−{formatCurrency(savingsCents / 100)}</span>
                </div>
                <div className="flex items-center justify-between font-bold text-gray-900 text-lg pt-1 border-t border-gray-100">
                  <span>Gesamt</span>
                  <span>{formatCurrency(totalCents / 100)}</span>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-500">Gesamt</span>
                <span className="text-xl font-semibold tabular-nums text-foreground">{formatCurrency(subtotalCents / 100)}</span>
              </div>
            )}

            <p className="text-sm text-muted">Endpreis · Einmalzahlung</p>

            {digitalPurchasesOpen && hasDigital && (
              <label className="flex min-h-11 items-start gap-3 cursor-pointer group py-2">
                <input
                  type="checkbox"
                  checked={withdrawalConsent}
                  onChange={e => setWithdrawalConsent(e.target.checked)}
                  className="mt-0.5 h-5 w-5 flex-shrink-0 rounded border-gray-300 accent-green-600 cursor-pointer"
                />
                <span className="text-sm text-muted leading-relaxed group-hover:text-gray-700 transition-colors">
                  Ich stimme ausdrücklich zu, dass mit der Ausführung des Vertrags vor Ablauf der Widerrufsfrist begonnen wird. Mir ist bekannt, dass ich dadurch mein Widerrufsrecht verliere, sobald die Bereitstellung der digitalen Inhalte begonnen hat.
                </span>
              </label>
            )}

            {digitalPurchasesOpen && !singleCreator && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{MIXED_CART_MESSAGE} Entferne die Produkte der anderen Coaches, um fortzufahren.</p>}
            {digitalPurchasesOpen && cartTooLarge && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">Entferne Artikel, bis höchstens {MAX_CART_ITEMS} Produkte im Warenkorb liegen.</p>}
            {digitalPurchasesOpen && belowMinimum && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">Der Betrag nach Rabatt muss 0 € oder mindestens 0,50 € betragen. Bitte ändere deinen Warenkorb oder wähle einen anderen Rabatt.</p>}
            {checkoutError && (
              <div role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                <span>{checkoutError}</span>
              </div>
            )}

            {digitalPurchasesOpen ? (
              <button
                onClick={handleCheckout}
                disabled={checkoutDisabled}
                className="button-base button-primary w-full min-h-12 font-semibold"
              >
                {loading ? (
                  <span className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>{checkoutError ? 'Erneut versuchen' : 'Zur Kasse'} <ArrowRight className="h-4 w-4" /></>
                )}
              </button>
            ) : (
              <p className="text-sm text-muted">Digitale Käufe sind vorübergehend pausiert.</p>
            )}

            <button onClick={clearCart} className="button-base w-full text-center text-sm text-muted hover:text-red-600">
              Warenkorb leeren
            </button>
          </div>
        )}
      </div>
    </>
  )
}
