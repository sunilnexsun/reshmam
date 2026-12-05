import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Info, RefreshCw, ShieldAlert } from 'lucide-react'
import { Button, Card, Field, InfoList, Input, Select, StatusBadge } from '@admin/_components/ui'
import { authHeader } from '@admin/_lib/firebase'
import { useDb } from '@admin/_lib/store'
import { INDIAN_STATES } from '@admin/customers/CustomerFormModal'
import { CopyButton, FormCard, ToggleField } from '@admin/settings/common'
import { useSectionForm } from '@admin/settings/useSectionForm'

const GSTIN_RE = /^[0-3]\d[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
const GST_RATES = [0, 5, 12, 18, 28]
const numberRules = (label, min = 0, max) => ({ valueAsNumber: true, required: `${label} is required`, validate: (x) => (Number.isFinite(x) && x >= min && (max == null || x <= max)) || `${label} must be ${max == null ? `at least ${min}` : `between ${min} and ${max}`}` })

export function TaxSettings({ canEdit }) {
  const db = useDb()
  const { register, control, watch, onSubmit, discard, formState: { errors, isDirty, isSubmitting } } = useSectionForm('settings.tax', db.settings.tax, { label: 'Tax & GST settings', transform: (v) => ({ ...v, defaultGst: Number(v.defaultGst), gstin: v.gstin.trim().toUpperCase(), invoicePrefix: v.invoicePrefix.trim().toUpperCase() }) })
  const enabled = watch('gstEnabled')
  return (
    <FormCard title="Tax & GST" subtitle="Applied to product prices and printed on invoices" id="set-tax" onSubmit={onSubmit} isDirty={isDirty} isSubmitting={isSubmitting} canEdit={canEdit} onReset={discard}>
      <div className="space-y-4">
        <ToggleField control={control} name="gstEnabled" label="Charge GST" description="Show the GST breakdown on invoices issued from now on. When off, new invoices are issued as a Bill of Supply without GST." disabled={!canEdit} />
        <p className="rounded-lg bg-surface px-3 py-2 text-xs text-muted">Selling prices always include GST — the storefront charges the catalogue price, and GST is worked out from it.</p>
        <ToggleField control={control} name="hsnOnInvoice" label="Show HSN codes on invoices" disabled={!canEdit || !enabled} />
      </div>
      <div className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
        <Field label="Default GST rate" htmlFor="t-gst" hint="Edible oils are typically 5% — confirm with your accountant"><Select id="t-gst" disabled={!enabled} options={GST_RATES.map((r) => ({ value: r, label: `${r}%` }))} {...register('defaultGst', { valueAsNumber: true })} /></Field>
        <Field label="GSTIN" required={enabled} error={errors.gstin} htmlFor="t-gstin" hint="15 characters: state code, PAN, entity no., Z, checksum">
          <Input id="t-gstin" className="uppercase" maxLength={15} placeholder="33AAAAA0000A1Z5" error={errors.gstin}
            {...register('gstin', { validate: (x, all) => (!all.gstEnabled && !x) || (x ? GSTIN_RE.test(x.trim().toUpperCase()) || 'Enter a valid 15-character GSTIN (e.g. 33AAAAA0000A1Z5)' : 'GSTIN is required when GST is charged') })} />
        </Field>
        <Field label="Place of supply (home state)" htmlFor="t-pos" hint="Same state → CGST + SGST, other states → IGST"><Select id="t-pos" options={INDIAN_STATES.filter((s) => s !== 'Other')} {...register('placeOfSupply')} /></Field>
        <Field label="Invoice number prefix" error={errors.invoicePrefix} htmlFor="t-inv"><Input id="t-inv" className="uppercase" maxLength={10} error={errors.invoicePrefix} {...register('invoicePrefix', { required: 'Prefix is required', pattern: { value: /^[A-Za-z0-9]{2,8}[-/]?$/, message: '2–8 letters/numbers, optional - or /' } })} /></Field>
      </div>
    </FormCard>
  )
}

export function PaymentSettings({ canEdit }) {
  const db = useDb()
  const rawPayment = db.settings?.payment
  const paymentDefaults = useMemo(
    () => ({
      cashfreeEnabled: rawPayment?.cashfreeEnabled !== false,
      codEnabled: rawPayment?.codEnabled !== false,
      codMaxOrder: Number(rawPayment?.codMaxOrder ?? 5000),
    }),
    [rawPayment?.cashfreeEnabled, rawPayment?.codEnabled, rawPayment?.codMaxOrder],
  )
  const { register, control, watch, onSubmit, discard, formState: { errors, isDirty, isSubmitting } } = useSectionForm(
    'settings.payment',
    paymentDefaults,
    { label: 'Payment settings', transform: (v) => ({ cashfreeEnabled: Boolean(v.cashfreeEnabled), codEnabled: Boolean(v.codEnabled), codMaxOrder: Number(v.codMaxOrder) }) },
  )
  const cod = watch('codEnabled')
  const [cfStatus, setCfStatus] = useState(null)
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    let active = true
    authHeader().then((headers) =>
      fetch('/api/admin/cashfree', { headers })
        .then((r) => r.json().catch(() => ({})))
        .then((data) => {
          if (active && data.ok) setCfStatus(data)
        })
        .catch(() => {}),
    )
    return () => { active = false }
  }, [])

  const fetchCashfreeStatus = async () => {
    setChecking(true)
    try {
      const res = await fetch('/api/admin/cashfree', { headers: await authHeader() })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.ok) setCfStatus(data)
    } catch {
      // Ignore transient load error
    } finally {
      setChecking(false)
    }
  }

  const origin = typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : (db.settings?.general?.storeUrl || 'https://www.reshmam.com')
  const statusBadge = !cfStatus
    ? 'Checking'
    : cfStatus.hasKeys
      ? 'Connected'
      : cfStatus.simulatorActive
        ? 'Simulated'
        : 'Not connected'
  const webhookUrl = `${origin.replace(/\/$/, '')}${cfStatus?.webhookPath || '/api/payments/cashfree/webhook'}`

  return (
    <div className="space-y-6">
      <Card
        title="Cashfree Gateway Status"
        subtitle="Server-side API configuration from environment variables"
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge status={statusBadge} />
            <Button type="button" size="sm" variant="outline" icon={RefreshCw} loading={checking} onClick={fetchCashfreeStatus}>
              Refresh
            </Button>
          </div>
        }
      >
        <InfoList
          items={[
            ['Gateway', 'Cashfree Payment Gateway (PG v3)'],
            ['Environment', cfStatus ? (cfStatus.env === 'production' ? 'Production (PROD)' : 'Sandbox (TEST)') : '—'],
            ['App ID', cfStatus?.appIdMasked || (cfStatus?.simulatorActive ? 'Local dev simulator active' : 'Not set')],
            ['Secret Key', cfStatus?.hasKeys ? 'Configured on server' : 'Not set'],
          ]}
        />

        <div className="mt-4 rounded-xl border border-line bg-surface p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-ink">Cashfree Webhook URL</p>
              <p className="mt-0.5 break-all font-mono text-xs text-muted">{webhookUrl}</p>
            </div>
            <CopyButton text={webhookUrl} />
          </div>
        </div>

        <p className="mt-4 flex items-start gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-muted">
          {cfStatus?.hasKeys ? (
            <CheckCircle2 className="mt-px h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
          ) : cfStatus?.simulatorActive ? (
            <Info className="mt-px h-4 w-4 shrink-0 text-sky-600" aria-hidden />
          ) : (
            <ShieldAlert className="mt-px h-4 w-4 shrink-0 text-amber-600" aria-hidden />
          )}
          <span>
            Cashfree keys are kept server-side via environment variables (<code className="font-mono">CASHFREE_APP_ID</code>,{' '}
            <code className="font-mono">CASHFREE_SECRET_KEY</code>, and <code className="font-mono">CASHFREE_ENV=TEST|PROD</code>) in{' '}
            <code className="font-mono">.env.local</code> or your hosting dashboard — never exposed to the browser.
            {cfStatus?.simulatorActive ? ' Currently running in local keyless sandbox simulator mode for development testing.' : ''}
          </span>
        </p>
      </Card>

      <FormCard title="Checkout Payment Methods" subtitle="Control Cashfree online payments and Cash on Delivery at checkout" id="set-payment" onSubmit={onSubmit} isDirty={isDirty} isSubmitting={isSubmitting} canEdit={canEdit} onReset={discard}>
        <section className="space-y-4">
          <ToggleField control={control} name="cashfreeEnabled" label="Cashfree (UPI, cards, net banking)" description="Accept online payments at checkout via Cashfree" disabled={!canEdit} />
        </section>
        <section className="mt-5 space-y-4 border-t border-line pt-5">
          <ToggleField control={control} name="codEnabled" label="Cash on Delivery" description="Let customers pay when the order arrives" disabled={!canEdit} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Maximum COD order value (₹)" error={errors.codMaxOrder} htmlFor="p-codmax" hint="Orders above this must be paid online via Cashfree">
              <Input id="p-codmax" type="number" min={0} step={1} disabled={!cod} error={errors.codMaxOrder} {...register('codMaxOrder', { ...numberRules('Maximum COD value', 1, 500000) })} />
            </Field>
          </div>
        </section>
      </FormCard>
    </div>
  )
}

export function ShippingSettings({ canEdit }) {
  const db = useDb()
  const { register, control, watch, onSubmit, discard, formState: { errors, isDirty, isSubmitting } } = useSectionForm('settings.shipping', db.settings.shipping, { label: 'Shipping settings', transform: (v) => ({ ...v, freeThreshold: Number(v.freeThreshold), tamilNaduFee: Number(v.tamilNaduFee), restOfIndiaFee: Number(v.restOfIndiaFee), couriers: v.couriers.split(',').map((c) => c.trim()).filter(Boolean).join(', ') }) })
  const [free, tn, roi] = watch(['freeThreshold', 'tamilNaduFee', 'restOfIndiaFee'])
  return (
    <FormCard title="Shipping Settings" subtitle="Delivery charges and dispatch promises shown at checkout" id="set-shipping" onSubmit={onSubmit} isDirty={isDirty} isSubmitting={isSubmitting} canEdit={canEdit} onReset={discard}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Free shipping above (₹)" error={errors.freeThreshold} htmlFor="s-free"><Input id="s-free" type="number" min={0} error={errors.freeThreshold} {...register('freeThreshold', numberRules('Free shipping threshold', 0, 100000))} /></Field>
        <Field label="Tamil Nadu fee (₹)" error={errors.tamilNaduFee} htmlFor="s-tn"><Input id="s-tn" type="number" min={0} error={errors.tamilNaduFee} {...register('tamilNaduFee', numberRules('Tamil Nadu fee', 0, 5000))} /></Field>
        <Field label="Rest of India fee (₹)" error={errors.restOfIndiaFee} htmlFor="s-roi"><Input id="s-roi" type="number" min={0} error={errors.restOfIndiaFee} {...register('restOfIndiaFee', numberRules('Rest of India fee', 0, 5000))} /></Field>
        <Field label="Dispatch time" required error={errors.dispatchDays} htmlFor="s-days"><Input id="s-days" error={errors.dispatchDays} {...register('dispatchDays', { required: 'Dispatch time is required' })} /></Field>
        <Field label="Couriers" htmlFor="s-cour" hint="Comma separated" className="sm:col-span-2"><Input id="s-cour" {...register('couriers')} /></Field>
      </div>
      <div className="mt-5 border-t border-line pt-5"><ToggleField control={control} name="pickupAvailable" label="Store pickup" description="Allow customers to collect orders from a branch" disabled={!canEdit} /></div>
      {Number.isFinite(free) && <p className="mt-5 rounded-lg bg-surface px-3 py-2 text-xs text-muted">Checkout preview: orders of ₹{Number(free).toLocaleString('en-IN')} or more ship free; below that, ₹{tn || 0} within Tamil Nadu and ₹{roi || 0} elsewhere in India.</p>}
    </FormCard>
  )
}
