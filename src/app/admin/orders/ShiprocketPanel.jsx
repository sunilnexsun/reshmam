'use client'
import { useEffect, useState } from 'react'
import { Link } from '@admin/_lib/navigation'
import { CalendarCheck2, ExternalLink, FileText, MapPin, PackagePlus, Printer, RefreshCw, Search, Send, Settings2, Truck, XCircle } from 'lucide-react'
import { Badge, Button, Card, DemoNote, Field, Input, Select, StatusBadge, useConfirm, useToast } from '@admin/_components/ui'
import { authHeader } from '@admin/_lib/firebase'
import { updateOrder, updateOrderStatus, useDb } from '@admin/_lib/store'
import { cn, dateTime, inr } from '@admin/_lib/format'
import { estimatePackageMetrics } from '@/lib/packaging'
import { awaitingPayment } from './orderUtils'

async function callShiprocket(method, body, query = '') {
  const res = await fetch(`/api/admin/shiprocket${query}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Shiprocket request failed (HTTP ${res.status})`)
  }
  return data
}

export default function ShiprocketPanel({ order, canManage }) {
  const db = useDb()
  const toast = useToast()
  const confirm = useConfirm()
  const srCfg = db.settings?.shiprocket || {}
  const sr = order.shiprocket || {}
  const estimated = estimatePackageMetrics(order.items || [], {
    weightKg: srCfg.defaultWeightKg || 1,
    lengthCm: srCfg.lengthCm || 20,
    breadthCm: srCfg.breadthCm || 15,
    heightCm: srCfg.heightCm || 12,
  })

  const [weightKg, setWeightKg] = useState(() => String(sr.weightKg || estimated.weightKg))
  const [lengthCm, setLengthCm] = useState(() => String(sr.lengthCm || estimated.lengthCm))
  const [breadthCm, setBreadthCm] = useState(() => String(sr.breadthCm || estimated.breadthCm))
  const [heightCm, setHeightCm] = useState(() => String(sr.heightCm || estimated.heightCm))
  const [pickupLocation, setPickupLocation] = useState(() => sr.pickupLocation || srCfg.pickupLocation || 'Primary')
  const [pickups, setPickups] = useState([])
  const [rates, setRates] = useState(null)
  const [selectedCourierId, setSelectedCourierId] = useState('')
  const [busyAction, setBusyAction] = useState('')
  const [configured, setConfigured] = useState(null)

  const unpaid = awaitingPayment(order)
  const hasShipment = Boolean(sr.shipmentId)
  const hasAwb = Boolean(sr.awbCode || order.trackingNumber)
  const awbCode = sr.awbCode || order.trackingNumber || ''
  const isFinal = ['Cancelled', 'Returned'].includes(order.status) && !hasShipment

  useEffect(() => {
    let active = true
    callShiprocket('GET', null, hasShipment ? '' : '?check=1')
      .then((d) => {
        if (!active) return
        setConfigured(Boolean(d.configured))
        if (d.pickupLocations?.length) {
          setPickups(d.pickupLocations)
          setPickupLocation((prev) => {
            const exact = d.pickupLocations.find((p) => p.pickupLocation.toLowerCase() === String(prev).trim().toLowerCase())
            if (exact) return exact.pickupLocation
            return (d.pickupLocations.find((p) => p.isPrimary) || d.pickupLocations[0]).pickupLocation
          })
        }
      })
      .catch(() => {})
    return () => { active = false }
  }, [hasShipment])

  if (isFinal) return null

  const applyPatch = (patch) => {
    if (!patch || typeof patch !== 'object') return
    if (patch.status && patch.status !== order.status) {
      try {
        updateOrderStatus(
          order.id,
          patch.status,
          patch.timeline?.[patch.timeline.length - 1]?.note || `Updated via Shiprocket (${patch.status})`,
          {
            ...(patch.courier ? { courier: patch.courier } : {}),
            ...(patch.trackingNumber ? { trackingNumber: patch.trackingNumber } : {}),
            ...(patch.shiprocket ? { shiprocket: patch.shiprocket } : {}),
          },
        )
        return
      } catch (err) {
        toast.warning(err.message)
      }
    }
    updateOrder(order.id, patch)
  }

  const onCheckRates = async () => {
    setBusyAction('rates')
    try {
      const [statusData, rateData] = await Promise.all([
        pickups.length ? Promise.resolve(null) : callShiprocket('GET', null, '?check=1').catch(() => null),
        callShiprocket('POST', {
          action: 'serviceability',
          orderId: order.id,
          order,
          weightKg: Number(weightKg) || 1,
          lengthCm: Number(lengthCm) || 18,
          breadthCm: Number(breadthCm) || 14,
          heightCm: Number(heightCm) || 12,
        }),
      ])
      if (statusData?.pickupLocations?.length) {
        setPickups(statusData.pickupLocations)
        setPickupLocation((prev) => {
          const exact = statusData.pickupLocations.find((p) => p.pickupLocation.toLowerCase() === String(prev).trim().toLowerCase())
          if (exact) return exact.pickupLocation
          return (statusData.pickupLocations.find((p) => p.isPrimary) || statusData.pickupLocations[0]).pickupLocation
        })
      }
      setRates(rateData.result)
      const rec = rateData.result?.recommendedCourier || rateData.result?.cheapestCourier
      if (rec) setSelectedCourierId(String(rec.courierId))
      if (!rateData.result?.serviceable) {
        toast.warning('No Shiprocket couriers returned for this destination PIN code.')
      } else {
        toast.success(`Found ${rateData.result.couriers.length} courier options`)
      }
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusyAction('')
    }
  }

  const onCreateAndShip = async () => {
    setBusyAction('create')
    try {
      const res = await callShiprocket('POST', {
        action: 'create_shipment',
        orderId: order.id,
        order,
        pickupLocation,
        weightKg: Number(weightKg) || 1,
        lengthCm: Number(lengthCm) || 18,
        breadthCm: Number(breadthCm) || 14,
        heightCm: Number(heightCm) || 12,
        courierId: selectedCourierId ? Number(selectedCourierId) : undefined,
        autoAssignAwb: true,
        markShipped: true,
      })
      applyPatch(res.orderPatch)
      if (res.warning) {
        toast.warning(res.warning, { title: 'Shipment created — AWB pending', duration: 6000 })
      } else {
        toast.success(`Shiprocket AWB ${res.orderPatch?.trackingNumber || ''} generated`)
      }
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusyAction('')
    }
  }

  const onAssignAwb = async () => {
    setBusyAction('awb')
    try {
      const res = await callShiprocket('POST', {
        action: 'assign_awb',
        orderId: order.id,
        order,
        shipmentId: sr.shipmentId,
        courierId: selectedCourierId ? Number(selectedCourierId) : undefined,
      })
      applyPatch(res.orderPatch)
      toast.success(`AWB assigned: ${res.orderPatch?.trackingNumber}`)
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusyAction('')
    }
  }

  const onPickup = async () => {
    setBusyAction('pickup')
    try {
      const res = await callShiprocket('POST', {
        action: 'request_pickup',
        orderId: order.id,
        order,
        shipmentId: sr.shipmentId,
      })
      applyPatch(res.orderPatch)
      toast.success('Courier pickup scheduled in Shiprocket')
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusyAction('')
    }
  }

  const onLabel = async () => {
    setBusyAction('label')
    try {
      const res = await callShiprocket('POST', {
        action: 'generate_label',
        orderId: order.id,
        order,
        shipmentId: sr.shipmentId,
      })
      applyPatch(res.orderPatch)
      if (res.labelUrl) {
        window.open(res.labelUrl, '_blank', 'noopener,noreferrer')
        toast.success('Shipping label ready')
      }
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusyAction('')
    }
  }

  const onManifest = async () => {
    setBusyAction('manifest')
    try {
      const res = await callShiprocket('POST', {
        action: 'generate_manifest',
        orderId: order.id,
        order,
        shipmentId: sr.shipmentId,
      })
      applyPatch(res.orderPatch)
      if (res.manifestUrl) {
        window.open(res.manifestUrl, '_blank', 'noopener,noreferrer')
        toast.success('Manifest opened')
      } else {
        toast.info('Manifest generated in Shiprocket dashboard.')
      }
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusyAction('')
    }
  }

  const onSyncTracking = async () => {
    setBusyAction('track')
    try {
      const res = await callShiprocket('POST', {
        action: 'sync_tracking',
        orderId: order.id,
        order,
        awb: awbCode,
      })
      applyPatch(res.orderPatch)
      toast.success(`Live status synced: ${res.tracking?.currentStatus || 'Up to date'}`)
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusyAction('')
    }
  }

  const onCancelSr = async () => {
    const ok = await confirm({
      title: 'Cancel Shiprocket shipment?',
      message: `Cancel Shiprocket order #${sr.shiprocketOrderId} for ${order.number}? This cancels only the courier booking in Shiprocket.`,
      confirmText: 'Cancel Shipment',
      danger: true,
    })
    if (!ok) return
    setBusyAction('cancel')
    try {
      const res = await callShiprocket('POST', {
        action: 'cancel_shipment',
        orderId: order.id,
        order,
        shiprocketOrderId: sr.shiprocketOrderId,
      })
      applyPatch(res.orderPatch)
      toast.success('Shiprocket shipment cancelled')
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusyAction('')
    }
  }

  return (
    <Card
      title={
        <span className="inline-flex items-center gap-2">
          <Truck className="h-4 w-4 text-accent" aria-hidden />
          Shiprocket Fulfillment &amp; Tracking
        </span>
      }
      subtitle={
        hasShipment
          ? `Order #${sr.shiprocketOrderId || '—'} · Shipment #${sr.shipmentId}`
          : 'Check courier rates, create shipment, generate AWB & print shipping label.'
      }
      actions={
        hasAwb ? (
          <StatusBadge status={sr.currentStatus || order.status} />
        ) : hasShipment ? (
          <Badge tone="amber">{sr.shipmentStatus || 'AWB Pending'}</Badge>
        ) : null
      }
    >
      {!hasShipment ? (
        <div className="space-y-4">
          {configured === false && (
            <DemoNote className="flex flex-wrap items-center justify-between gap-2">
              <span>Shiprocket API credentials are not configured yet. Connect your Shiprocket API User first.</span>
              <Link to="/settings?tab=shiprocket" className="inline-flex items-center gap-1 font-semibold text-primary underline">
                <Settings2 className="h-3.5 w-3.5" /> Configure in Settings
              </Link>
            </DemoNote>
          )}
          {unpaid && (
            <DemoNote>
              Online payment is <b>{order.paymentStatus}</b>. Confirm payment before creating a Shiprocket shipment.
            </DemoNote>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Field label="Weight (kg)" htmlFor="sr-w" className="col-span-1">
              <Input id="sr-w" type="number" step="0.05" min="0.1" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} disabled={!canManage} />
            </Field>
            <Field label="Length (cm)" htmlFor="sr-l" className="col-span-1">
              <Input id="sr-l" type="number" min="1" value={lengthCm} onChange={(e) => setLengthCm(e.target.value)} disabled={!canManage} />
            </Field>
            <Field label="Breadth (cm)" htmlFor="sr-b" className="col-span-1">
              <Input id="sr-b" type="number" min="1" value={breadthCm} onChange={(e) => setBreadthCm(e.target.value)} disabled={!canManage} />
            </Field>
            <Field label="Height (cm)" htmlFor="sr-h" className="col-span-1">
              <Input id="sr-h" type="number" min="1" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} disabled={!canManage} />
            </Field>
            <Field label="Pickup Location" htmlFor="sr-pick" className="col-span-2 sm:col-span-1">
              {pickups.length > 0 ? (
                <Select
                  id="sr-pick"
                  value={pickupLocation}
                  onChange={(e) => setPickupLocation(e.target.value)}
                  options={pickups.map((p) => ({ value: p.pickupLocation, label: `${p.pickupLocation} (${p.pinCode})` }))}
                  disabled={!canManage}
                />
              ) : (
                <Input id="sr-pick" value={pickupLocation} onChange={(e) => setPickupLocation(e.target.value)} disabled={!canManage} />
              )}
            </Field>
          </div>

          {rates?.couriers?.length > 0 && (
            <div className="rounded-xl border border-line bg-surface/50 p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                Available Couriers ({rates.couriers.length}) · Select courier or leave recommended
              </p>
              <div className="scroll-thin max-h-52 space-y-1.5 overflow-y-auto pr-1">
                {rates.couriers.map((c) => {
                  const chosen = selectedCourierId === String(c.courierId)
                  const recommended = rates.recommendedCourierId === c.courierId
                  return (
                    <label
                      key={c.courierId}
                      className={cn(
                        'flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition',
                        chosen ? 'border-accent bg-accent-soft/50' : 'border-line bg-white hover:bg-surface',
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="sr-courier"
                          checked={chosen}
                          onChange={() => setSelectedCourierId(String(c.courierId))}
                          className="accent-[#16a34a]"
                        />
                        <span className="font-semibold text-ink">{c.name}</span>
                        {recommended && <Badge tone="green">Recommended</Badge>}
                      </span>
                      <span className="flex items-center gap-3 text-muted">
                        <span>{c.estimatedDays ? `${c.estimatedDays} days` : c.etd || 'Standard'}</span>
                        <b className="text-ink">{inr(c.totalCharge)}</b>
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>
          )}

          {canManage && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" icon={Search} loading={busyAction === 'rates'} onClick={onCheckRates}>
                Check Courier Rates
              </Button>
              <Button
                size="sm"
                icon={PackagePlus}
                loading={busyAction === 'create'}
                disabled={unpaid}
                onClick={onCreateAndShip}
              >
                Create Shipment &amp; Generate AWB
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <dl className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-surface/50 p-3.5 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0">
              <dt className="text-xs text-muted">Courier</dt>
              <dd className="mt-0.5 truncate font-semibold text-ink">{sr.courierName || order.courier || 'Pending AWB'}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-muted">AWB Number</dt>
              <dd className="mt-0.5 truncate font-mono font-semibold text-primary">{awbCode || 'Not assigned'}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-muted">ETD / Status</dt>
              <dd className="mt-0.5 truncate font-medium text-ink">{sr.etd || sr.currentStatus || sr.shipmentStatus || '—'}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-muted">Last Synced</dt>
              <dd className="mt-0.5 truncate text-xs font-medium text-ink">{sr.lastSyncedAt ? dateTime(sr.lastSyncedAt) : '—'}</dd>
            </div>
          </dl>

          <div className="flex flex-wrap gap-2">
            {canManage && !hasAwb && (
              <Button size="sm" icon={Send} loading={busyAction === 'awb'} onClick={onAssignAwb}>
                Assign Courier &amp; AWB
              </Button>
            )}
            {canManage && hasAwb && (
              <>
                <Button size="sm" variant="outline" icon={CalendarCheck2} loading={busyAction === 'pickup'} onClick={onPickup}>
                  Request Pickup
                </Button>
                <Button size="sm" variant="outline" icon={Printer} loading={busyAction === 'label'} onClick={onLabel}>
                  Shipping Label PDF
                </Button>
                <Button size="sm" variant="outline" icon={FileText} loading={busyAction === 'manifest'} onClick={onManifest}>
                  Manifest
                </Button>
                <Button size="sm" variant="secondary" icon={RefreshCw} loading={busyAction === 'track'} onClick={onSyncTracking}>
                  Sync Tracking
                </Button>
              </>
            )}
            {(sr.trackUrl || awbCode) && (
              <Button
                as="a"
                size="sm"
                variant="outline"
                icon={ExternalLink}
                href={sr.trackUrl || `https://shiprocket.co/tracking/${encodeURIComponent(awbCode)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Track on Shiprocket
              </Button>
            )}
            {canManage && sr.shiprocketOrderId && !['CANCELED', 'CANCELLED'].includes(String(sr.shipmentStatus || '').toUpperCase()) && !['Delivered', 'Cancelled'].includes(order.status) && (
              <Button size="sm" variant="danger-outline" icon={XCircle} loading={busyAction === 'cancel'} onClick={onCancelSr}>
                Cancel Shipment
              </Button>
            )}
          </div>

          {Array.isArray(sr.scans) && sr.scans.length > 0 && (
            <div className="rounded-xl border border-line bg-white p-3.5">
              <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-muted">
                Live Courier Scan History ({sr.scans.length})
              </p>
              <ul className="scroll-thin max-h-52 space-y-2.5 overflow-y-auto pr-1 text-xs">
                {sr.scans.slice(0, 12).map((scan, idx) => (
                  <li key={`${scan.date}-${idx}`} className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                    <div className="min-w-0">
                      <p className="font-medium text-ink">{scan.activity || scan.status}</p>
                      <p className="text-[11px] text-muted">{[scan.location, scan.date].filter(Boolean).join(' · ')}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}
