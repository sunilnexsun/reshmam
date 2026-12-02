'use client'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { ShoppingBag } from 'lucide-react'
import { Button, Field, ImageUploader, Input, Modal, Select, useToast } from '@admin/_components/ui'
import { createItem, getState, logActivity, updateItem } from '@admin/_lib/store'

const blank = { name: '', label: '', url: '', order: 1, status: 'Active' }

/** Add / edit a marketplace tile shown in the Home page "Also Available On" section. */
export default function MarketplaceModal({ open, onClose, marketplace }) {
  const toast = useToast()
  const [logo, setLogo] = useState(marketplace?.logo || '')
  const [defaults] = useState(() =>
    marketplace
      ? { ...blank, ...marketplace, url: marketplace.url === '#' ? '' : marketplace.url || '' }
      : { ...blank, order: Math.max(0, ...(getState().marketplaces || []).map((m) => Number(m.order) || 0)) + 1 },
  )

  const { register, handleSubmit, control, formState: { errors, isSubmitting } } = useForm({ defaultValues: defaults })
  const [name, label] = useWatch({ control, name: ['name', 'label'] })

  const onSubmit = (v) => {
    const cleanUrl = (v.url || '').trim()
    const data = {
      name: v.name.trim(),
      label: (v.label || '').trim(),
      url: cleanUrl || '#',
      logo: logo || '',
      width: marketplace?.width || 240,
      order: Number(v.order),
      status: v.status,
    }
    if (marketplace) updateItem('marketplaces', marketplace.id, data)
    else createItem('marketplaces', data, 'mk')
    logActivity('marketing', `Marketplace ${marketplace ? 'updated' : 'added'}: ${data.name}`)
    toast.success(marketplace ? 'Marketplace updated' : 'Marketplace added')
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={marketplace ? 'Edit Marketplace' : 'Add Marketplace'}
      subtitle="Upload a logo and link for the Home page “Also Available On” section."
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="marketplace-form" loading={isSubmitting}>
            {marketplace ? 'Save Changes' : 'Add Marketplace'}
          </Button>
        </>
      }
    >
      <form id="marketplace-form" onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <p className="label">App / Marketplace Logo</p>
          <ImageUploader
            storagePath="marketplaces"
            images={logo ? [logo] : []}
            max={1}
            onChange={(imgs) => setLogo(imgs[0] || '')}
            onError={(m) => toast.error(m)}
          />
        </div>

        <div className="sm:col-span-2">
          <p className="label">Storefront Tile Preview</p>
          <div className="flex h-20 items-center justify-center rounded-xl border border-line bg-surface/40 px-4">
            {logo ? (
              <span className="flex flex-col items-center gap-1.5">
                <img src={logo} alt={name || 'Logo preview'} className="h-7 w-auto object-contain" />
                {label && <span className="text-sm font-bold leading-none text-ink">{label}</span>}
              </span>
            ) : (
              <span className="flex items-center gap-2 font-serif text-lg font-bold text-primary">
                <ShoppingBag className="h-5 w-5" aria-hidden />
                {name || 'Marketplace Name'}
              </span>
            )}
          </div>
        </div>

        <Field label="Marketplace Name" required error={errors.name} htmlFor="mk-name">
          <Input
            id="mk-name"
            placeholder="e.g. Amazon, Blinkit, BigBasket"
            error={errors.name}
            {...register('name', { required: 'Name is required', maxLength: { value: 60, message: 'Keep it under 60 characters' } })}
          />
        </Field>

        <Field label="Optional Text Below Logo" htmlFor="mk-label" hint="e.g. Instamart under Swiggy icon">
          <Input id="mk-label" placeholder="Optional label" {...register('label', { maxLength: { value: 40, message: 'Keep it under 40 characters' } })} />
        </Field>

        <Field
          label="Store Link URL"
          htmlFor="mk-url"
          className="sm:col-span-2"
          error={errors.url}
          hint="Full https:// link to your listing. Leave blank if coming soon."
        >
          <Input
            id="mk-url"
            placeholder="https://www.amazon.in/..."
            error={errors.url}
            {...register('url', {
              validate: (v) => !v?.trim() || v.trim() === '#' || /^https?:\/\/[^\s]+$/i.test(v.trim()) || 'Enter a valid http:// or https:// URL',
            })}
          />
        </Field>

        <Field label="Display Order" required error={errors.order} htmlFor="mk-order" hint="Lower numbers show first">
          <Input
            id="mk-order"
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            error={errors.order}
            {...register('order', { validate: (x) => (Number.isInteger(Number(x)) && Number(x) >= 1 && x !== '') || 'Enter a whole number of at least 1' })}
          />
        </Field>

        <Field label="Status" htmlFor="mk-status">
          <Select id="mk-status" options={['Active', 'Inactive']} {...register('status')} />
        </Field>
      </form>
    </Modal>
  )
}
