import { useNavigate } from '@admin/_lib/navigation'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { AlertTriangle, ArrowRight, Bot, CheckCircle2, Database, MessageCircle, RefreshCw, RotateCcw, Truck, UploadCloud, XCircle } from 'lucide-react'
import { Badge, Button, Card, DemoNote, Field, InfoList, Input, StatusBadge, useConfirm, useToast } from '@admin/_components/ui'
import { CopyButton, FormCard, SecretInput, ToggleField } from '@admin/settings/common'
import { authHeader, firebaseConfig } from '@admin/_lib/firebase'
import { logActivity, resetDemoData, syncSeedToFirestore, updateSection, useDb } from '@admin/_lib/store'
import { dateTime } from '@admin/_lib/format'

function IntegrationCard({ icon: Icon, tone, title, text, status, items, to, cta, note }) {
  return (
    <Card title={title} actions={<StatusBadge status={status} />}>
      <div className="flex items-start gap-3">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icon className="h-5 w-5" /></span>
        <p className="text-sm text-muted">{text}</p>
      </div>
      <InfoList className="mt-4" items={items} />
      {note && <DemoNote className="mt-4">{note}</DemoNote>}
      <Button as="link" to={to} variant="outline" iconRight={ArrowRight} className="mt-4">{cta}</Button>
    </Card>
  )
}

export function WhatsAppApiSettings() {
  const db = useDb()
  const c = db.whatsapp.config
  return (
    <IntegrationCard icon={MessageCircle} tone="bg-green-50 text-green-700" title="WhatsApp API" status={c.status || 'Not connected'}
      text="Credentials, webhook, templates and automations are managed on the WhatsApp Automation page."
      items={[['Automation', c.enabled ? 'Enabled' : 'Disabled'], ['Phone Number ID', c.phoneNumberId || 'Not set'], ['Business account ID', c.wabaId || 'Not set'], ['API version', c.apiVersion], ['Last checked', c.lastChecked ? dateTime(c.lastChecked) : 'Never'], ['Active automations', `${db.whatsapp.automations.filter((a) => a.enabled).length} of ${db.whatsapp.automations.length}`]]}
      note={c.status !== 'Connected' ? 'Not connected: messages cannot be sent until the backend verifies the Cloud API credentials.' : null}
      to="/whatsapp" cta="Open WhatsApp Automation" />
  )
}

export function AiSettings() {
  const db = useDb()
  const s = db.chatbot.settings
  const configured = s.provider && s.provider !== 'Not configured'
  return (
    <IntegrationCard icon={Bot} tone="bg-violet-50 text-violet-600" title="AI Configuration" status="Not connected"
      text="Provider, model, API key, tone and handover rules are managed in AI Chatbot → Settings."
      items={[['Chatbot', s.enabled ? 'Enabled' : 'Disabled'], ['Provider', s.provider || 'Not configured'], ['Model', s.model || '—'], ['API key', configured && s.apiKey ? 'Entered (stored in browser for demo)' : 'Not set'], ['Temperature', String(s.temperature)], ['Human handover', s.handover ? 'On' : 'Off']]}
      note="No AI provider is called from this frontend. Replies use flows and the knowledge base until the backend proxies requests to the provider."
      to="/ai-chatbot?tab=settings" cta="Open AI Chatbot settings" />
  )
}

export function FirebaseSettings() {
  const toast = useToast()
  const db = useDb()
  const [syncing, setSyncing] = useState(false)

  const handleSync = async () => {
    setSyncing(true)
    try {
      const ok = await syncSeedToFirestore(db)
      if (ok) {
        toast.success('Successfully synchronized all products, categories, brands, orders & customers to Firestore!')
      } else {
        toast.error('Could not complete Firestore sync. Check browser console.')
      }
    } catch (err) {
      toast.error(err.message || 'Sync failed')
    } finally {
      setSyncing(false)
    }
  }

  return (
    <Card title="Firebase & Firestore Cloud Database" actions={<StatusBadge status="Connected" />}>
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
          <Database className="h-5 w-5" />
        </span>
        <div>
          <p className="text-sm font-medium text-ink">Connected to Firebase Project &ldquo;{firebaseConfig.projectId}&rdquo;</p>
          <p className="text-xs text-muted">Cloud Firestore and Firebase Storage are actively syncing products, orders, categories, and brands.</p>
        </div>
      </div>

      <InfoList
        className="mt-4"
        items={[
          ['Project ID', firebaseConfig.projectId],
          ['Auth Domain', firebaseConfig.authDomain],
          ['Storage Bucket', firebaseConfig.storageBucket],
          ['Authentication', 'Email / Password'],
          ['Database', 'Cloud Firestore (Real-time snapshots)'],
          ['Storage Limit', 'Max 4 images per product (2 MB max per image)'],
        ]}
      />

      <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-4">
        <div className="mr-auto">
          <p className="text-xs font-semibold text-ink">Sync Database to Firestore</p>
          <p className="text-xs text-muted">Push all local products, categories, brands, orders, and settings to Cloud Firestore.</p>
        </div>
        <Button icon={UploadCloud} loading={syncing} onClick={handleSync}>
          Sync to Firestore Now
        </Button>
      </div>
    </Card>
  )
}

export function DangerZone() {
  const toast = useToast()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const onReset = async () => {
    if (!(await confirm({ title: 'Reset all demo data?', message: 'This replaces every product, order, customer, branch, setting and user with the original sample data. All changes made in this browser will be lost.', confirmText: 'Reset data' }))) return
    resetDemoData()
    toast.success('Demo data has been reset')
    navigate('/settings?tab=general', { replace: true })
  }
  return (
    <Card title={<span className="text-red-700">Danger Zone</span>} className="border-red-200">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600"><AlertTriangle className="h-5 w-5" /></span>
          <div>
            <p className="font-semibold">Reset demo data</p>
            <p className="mt-0.5 text-sm text-muted">Restore the original sample data stored in this browser. Users and passwords also return to the defaults.</p>
          </div>
        </div>
        <Button variant="danger" icon={RotateCcw} onClick={onReset}>Reset demo data</Button>
      </div>
    </Card>
  )
}

export function ShiprocketSettings({ canEdit }) {
  const db = useDb()
  const toast = useToast()
  const ship = db.settings?.shipping || { freeThreshold: 1500, tamilNaduFee: 60, restOfIndiaFee: 120, dispatchDays: '1–2 working days', pickupAvailable: true }
  const sr = db.settings?.shiprocket || {
    enabled: true,
    pickupLocation: 'Primary',
    pickupPincode: db.settings?.company?.pincode || '628502',
    defaultWeightKg: 1.2,
    lengthCm: 20,
    breadthCm: 15,
    heightCm: 12,
    useLiveRatesAtCheckout: true,
    autoSyncTracking: true,
  }
  const defaults = {
    ...sr,
    freeThreshold: Number(ship.freeThreshold ?? 1500),
    tamilNaduFee: Number(ship.tamilNaduFee ?? 60),
    restOfIndiaFee: Number(ship.restOfIndiaFee ?? 120),
    dispatchDays: ship.dispatchDays || '1–2 working days',
  }
  const [serverStatus, setServerStatus] = useState(null)
  const [checking, setChecking] = useState(false)
  const [credEmail, setCredEmail] = useState('')
  const [credPassword, setCredPassword] = useState('')
  const [credChannelId, setCredChannelId] = useState('')
  const [credWebhookToken, setCredWebhookToken] = useState('')
  const [savingCreds, setSavingCreds] = useState(false)

  useEffect(() => {
    let active = true
    authHeader().then((headers) =>
      fetch('/api/admin/shiprocket', { headers })
        .then((r) => r.json().catch(() => ({})))
        .then((data) => {
          if (!active || !data.ok) return
          setServerStatus(data)
          if (data.channelId) setCredChannelId(data.channelId)
        })
        .catch(() => {}),
    )
    return () => { active = false }
  }, [])

  const { register, control, reset, setValue, handleSubmit, formState: { isDirty, isSubmitting } } = useForm({
    defaultValues: defaults,
  })
  useEffect(() => {
    reset(defaults)
  }, [db.settings?.shiprocket, db.settings?.shipping, reset]) // eslint-disable-line react-hooks/exhaustive-deps

  const origin = typeof window !== 'undefined' ? window.location.origin : (db.settings?.general?.storeUrl || 'https://www.reshmam.com')
  const webhookUrl = `${origin.replace(/\/$/, '')}/api/webhooks/shiprocket`

  const checkConnection = async () => {
    setChecking(true)
    try {
      const res = await fetch('/api/admin/shiprocket?check=1', {
        headers: await authHeader(),
      })
      const data = await res.json().catch(() => ({}))
      setServerStatus(data)
      if (!data.configured) {
        toast.warning('Enter your Shiprocket API User email & password below first.')
      } else if (data.connected) {
        toast.success(`Connected to Shiprocket (${data.pickupLocations?.length || 0} pickup address found)`)
      } else {
        toast.error(data.error || 'Could not authenticate with Shiprocket.')
      }
    } catch {
      toast.error('Failed to check Shiprocket server status.')
    } finally {
      setChecking(false)
    }
  }

  const onSaveCredentials = async (e) => {
    e.preventDefault()
    setSavingCreds(true)
    try {
      const res = await fetch('/api/admin/shiprocket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
        body: JSON.stringify({
          action: 'save_credentials',
          email: credEmail.trim(),
          password: credPassword.trim(),
          channelId: credChannelId.trim(),
          webhookToken: credWebhookToken.trim(),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        toast.error(data.error || 'Could not verify Shiprocket credentials.')
        return
      }
      setServerStatus(data)
      setCredPassword('')
      setCredWebhookToken('')
      if (data.pickupLocations?.length === 1) {
        setValue('pickupLocation', data.pickupLocations[0].pickupLocation, { shouldDirty: true })
        setValue('pickupPincode', data.pickupLocations[0].pinCode, { shouldDirty: true })
      }
      logActivity('settings', 'Shiprocket API credentials connected')
      toast.success('Shiprocket connected and credentials saved securely on the server!')
    } catch {
      toast.error('Failed to save Shiprocket credentials.')
    } finally {
      setSavingCreds(false)
    }
  }

  const onSave = handleSubmit((v) => {
    updateSection('settings.shiprocket', {
      enabled: Boolean(v.enabled),
      pickupLocation: String(v.pickupLocation || 'Primary').trim(),
      pickupPincode: String(v.pickupPincode || '628502').replace(/\D/g, '').slice(0, 6),
      defaultWeightKg: Number(v.defaultWeightKg || 1),
      lengthCm: Number(v.lengthCm || 18),
      breadthCm: Number(v.breadthCm || 14),
      heightCm: Number(v.heightCm || 12),
      useLiveRatesAtCheckout: Boolean(v.useLiveRatesAtCheckout),
      autoSyncTracking: Boolean(v.autoSyncTracking),
    })
    updateSection('settings.shipping', {
      freeThreshold: Math.max(0, Number(v.freeThreshold ?? 1499)),
      tamilNaduFee: Math.max(0, Number(v.tamilNaduFee ?? 60)),
      restOfIndiaFee: Math.max(0, Number(v.restOfIndiaFee ?? 120)),
      dispatchDays: String(v.dispatchDays || '1–2 working days').trim(),
    })
    logActivity('settings', 'Shiprocket & delivery settings updated')
    toast.success('Shiprocket & delivery settings saved')
  })

  return (
    <div className="space-y-6">
      <Card
        title="Shiprocket API Connection"
        subtitle="Connect your Shiprocket account via server environment variables for courier booking, AWB labels, and live tracking."
        actions={
          serverStatus ? (
            <StatusBadge status={serverStatus.connected ? 'Connected' : 'Not connected'} />
          ) : (
            <Badge tone="gray">Click Test Connection</Badge>
          )
        }
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-primary">
              <Truck className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold text-ink">Shiprocket Courier &amp; Tracking</p>
              <p className="text-xs text-muted">
                Enter your Shiprocket API User credentials below (stored server-only), or set <code className="font-mono">SHIPROCKET_EMAIL</code> &amp; <code className="font-mono">SHIPROCKET_PASSWORD</code> in <code className="font-mono">.env.local</code>.
              </p>
            </div>
          </div>
          <Button variant="outline" icon={RefreshCw} loading={checking} onClick={checkConnection} className="sm:ml-auto">
            Test Connection &amp; Load Pickups
          </Button>
        </div>

        {serverStatus && (
          <div className="mt-4 space-y-3 border-t border-line pt-4 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                {serverStatus.configured ? <CheckCircle2 className="h-4 w-4 text-accent" /> : <XCircle className="h-4 w-4 text-red-600" />}
                Credentials: {serverStatus.configured ? `Saved (${serverStatus.emailMasked} · ${serverStatus.source === 'env' ? '.env.local' : 'Admin Settings'})` : 'Not configured yet'}
              </span>
              <span className="inline-flex items-center gap-1.5 text-muted">
                Webhook secret: {serverStatus.webhookSecretConfigured ? 'Configured' : 'Optional (not set)'}
              </span>
            </div>

            {serverStatus.error && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">{serverStatus.error}</p>
            )}

            {Array.isArray(serverStatus.pickupLocations) && serverStatus.pickupLocations.length > 0 && (
              <div className="rounded-xl border border-line bg-surface/50 p-3">
                <p className="mb-2 font-semibold text-ink">Verified Pickup Addresses in Shiprocket</p>
                <ul className="space-y-2">
                  {serverStatus.pickupLocations.map((p) => (
                    <li key={p.id || p.pickupLocation} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 py-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-ink">
                          {p.pickupLocation} {p.isPrimary && <Badge tone="primary" className="ml-1">Primary</Badge>}
                        </p>
                        <p className="truncate text-muted">{p.address}, {p.city}, {p.state} – {p.pinCode}</p>
                      </div>
                      {canEdit && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setValue('pickupLocation', p.pickupLocation, { shouldDirty: true })
                            setValue('pickupPincode', p.pinCode, { shouldDirty: true })
                            toast.info(`Selected pickup "${p.pickupLocation}" — click Save Changes below.`)
                          }}
                        >
                          Use as default
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="mt-4 border-t border-line pt-4">
          <label htmlFor="sr-wh-url" className="label">Shiprocket Webhook URL</label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input id="sr-wh-url" readOnly value={webhookUrl} className="bg-surface font-mono text-xs" />
            <CopyButton value={webhookUrl} ariaLabel="Copy Shiprocket webhook URL" />
          </div>
          <p className="mt-1 text-xs text-muted">
            Paste this into Shiprocket → Settings → API → Webhooks to automatically update order status when Shiprocket scans change.
          </p>
        </div>
      </Card>

      {canEdit && (
        <Card
          title="Shiprocket API User Credentials"
          subtitle="Create an API User in Shiprocket (Settings → API → Configure → Add New API User) and save its email & password here."
        >
          <form onSubmit={onSaveCredentials} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="API User Email" required htmlFor="sr-api-email" hint="Must be the Shiprocket API User email (not an OTP-locked owner login)">
                <Input
                  id="sr-api-email"
                  type="email"
                  required
                  value={credEmail}
                  onChange={(e) => setCredEmail(e.target.value)}
                  placeholder={serverStatus?.emailMasked || 'api-user@yourstore.com'}
                />
              </Field>
              <Field
                label="API User Password"
                required={!serverStatus?.configured}
                htmlFor="sr-api-pass"
                hint={serverStatus?.configured ? 'Saved on server — enter a new password only to replace it' : 'Password set for that API User in Shiprocket'}
              >
                <SecretInput
                  id="sr-api-pass"
                  value={credPassword}
                  onChange={(e) => setCredPassword(e.target.value)}
                  placeholder={serverStatus?.configured ? '••••••••••••' : 'Enter API user password'}
                />
              </Field>
              <Field label="Webhook Secret Token (optional)" htmlFor="sr-api-wh" hint="Matches x-api-key in Shiprocket Webhook settings">
                <SecretInput
                  id="sr-api-wh"
                  value={credWebhookToken}
                  onChange={(e) => setCredWebhookToken(e.target.value)}
                  placeholder="Optional secret token"
                />
              </Field>
              <Field label="Channel ID (optional)" htmlFor="sr-api-ch" hint="Leave blank to use your default Shiprocket custom channel">
                <Input
                  id="sr-api-ch"
                  value={credChannelId}
                  onChange={(e) => setCredChannelId(e.target.value)}
                  placeholder="Optional numeric channel ID"
                />
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              <p className="text-xs text-muted">Tested directly against Shiprocket API before saving. Stored server-only.</p>
              <Button type="submit" loading={savingCreds}>
                Save Credentials &amp; Test Connection
              </Button>
            </div>
          </form>
        </Card>
      )}

      <FormCard
        title="Default Package &amp; Checkout Rules"
        subtitle="Used when creating Shiprocket shipments and checking delivery availability at checkout."
        id="set-shiprocket"
        onSubmit={onSave}
        isDirty={isDirty}
        isSubmitting={isSubmitting}
        canEdit={canEdit}
        onReset={() => reset(defaults)}
      >
        <div className="space-y-4">
          <ToggleField control={control} name="enabled" label="Enable Shiprocket integration" description="Check PIN code serviceability at checkout and allow creating shipments in Orders" disabled={!canEdit} />
          <ToggleField control={control} name="useLiveRatesAtCheckout" label="Use live Shiprocket courier rates at checkout" description="When off, customers pay your Tamil Nadu / Rest-of-India flat shipping rates (free above threshold) while Shiprocket handles PIN checks &amp; delivery estimates" disabled={!canEdit} />
          <ToggleField control={control} name="autoSyncTracking" label="Auto-refresh live tracking on Track Order" description="Sync fresh courier scan checkpoints when customers check their order status" disabled={!canEdit} />
        </div>

        <div className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
          <Field label="Default Pickup Location Nickname" htmlFor="sr-loc" hint="Exact nickname from Shiprocket → Settings → Pickup Address">
            <Input id="sr-loc" placeholder="Primary" {...register('pickupLocation')} />
          </Field>
          <Field label="Origin Pickup PIN Code" htmlFor="sr-pin" hint="Dispatch branch 6-digit PIN code">
            <Input id="sr-pin" inputMode="numeric" maxLength={6} placeholder="628502" {...register('pickupPincode')} />
          </Field>
          <Field label="Fallback Weight (kg)" htmlFor="sr-wt" hint="Auto-calculated from ml/L/kg when possible">
            <Input id="sr-wt" type="number" step="0.05" min="0.1" {...register('defaultWeightKg', { valueAsNumber: true })} />
          </Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Length (cm)" htmlFor="sr-len"><Input id="sr-len" type="number" min="1" {...register('lengthCm', { valueAsNumber: true })} /></Field>
            <Field label="Breadth (cm)" htmlFor="sr-brd"><Input id="sr-brd" type="number" min="1" {...register('breadthCm', { valueAsNumber: true })} /></Field>
            <Field label="Height (cm)" htmlFor="sr-hgt"><Input id="sr-hgt" type="number" min="1" {...register('heightCm', { valueAsNumber: true })} /></Field>
          </div>
          <Field label="Free Shipping Above (₹)" htmlFor="sr-free" hint="Free delivery across PIN codes at or above this order amount">
            <Input id="sr-free" type="number" min="0" {...register('freeThreshold', { valueAsNumber: true })} />
          </Field>
          <Field label="Fallback Dispatch Promise" htmlFor="sr-disp">
            <Input id="sr-disp" placeholder="1–2 working days" {...register('dispatchDays')} />
          </Field>
          <Field label="Tamil Nadu Fallback Fee (₹)" htmlFor="sr-tn">
            <Input id="sr-tn" type="number" min="0" {...register('tamilNaduFee', { valueAsNumber: true })} />
          </Field>
          <Field label="Rest of India Fallback Fee (₹)" htmlFor="sr-roi">
            <Input id="sr-roi" type="number" min="0" {...register('restOfIndiaFee', { valueAsNumber: true })} />
          </Field>
        </div>
      </FormCard>
    </div>
  )
}
