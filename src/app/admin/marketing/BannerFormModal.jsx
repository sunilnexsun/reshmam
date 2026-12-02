import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Button, Field, ImageUploader, Input, Modal, Select, useToast } from '@admin/_components/ui'
import { createItem, getState, logActivity, updateItem } from '@admin/_lib/store'

function deactivateOtherHeroBanners(activeId) {
  const others = (getState().banners || []).filter(
    (b) => b.id !== activeId && (b.position || 'Home – Hero') === 'Home – Hero' && b.status === 'Active',
  )
  others.forEach((b) => updateItem('banners', b.id, { status: 'Inactive' }))
}

/** Simple 1-image Home Hero banner modal. */
export default function BannerFormModal({ open, onClose, banner }) {
  const toast = useToast()
  const [image, setImage] = useState(banner?.image || '')
  const [imageError, setImageError] = useState('')
  const [defaults] = useState(() => ({
    link: banner?.link || '/products',
    status: banner?.status || 'Active',
  }))
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ defaultValues: defaults })

  const onSubmit = (v) => {
    if (!image) {
      setImageError('Please upload 1 banner image')
      return
    }
    const data = {
      mediaType: 'image',
      title: banner?.title || 'Home Hero Banner',
      link: (v.link || '').trim() || '/products',
      position: 'Home – Hero',
      order: banner?.order || 1,
      status: v.status,
      showOverlay: false,
      image,
      videoUrl: '',
    }
    if (banner) {
      updateItem('banners', banner.id, data)
      if (data.status === 'Active') deactivateOtherHeroBanners(banner.id)
    } else {
      const created = createItem('banners', data, 'bn')
      if (data.status === 'Active') deactivateOtherHeroBanners(created.id)
    }
    logActivity('marketing', `Home hero banner ${banner ? 'updated' : 'added'}`)
    toast.success(banner ? 'Banner updated' : 'Banner added')
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={banner ? 'Edit Banner' : 'Add Banner'}
      subtitle="Upload 1 banner image for the Home page hero section."
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="banner-form" loading={isSubmitting}>
            {banner ? 'Save Banner' : 'Upload & Save'}
          </Button>
        </>
      }
    >
      <form id="banner-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <div>
          <p className="label">
            Banner Image <span className="text-red-500">*</span>
          </p>
          <ImageUploader
            storagePath="banners"
            images={image ? [image] : []}
            max={1}
            onChange={(imgs) => {
              setImage(imgs[0] || '')
              if (imgs[0]) setImageError('')
            }}
            onError={(m) => toast.error(m)}
          />
          {imageError && <p role="alert" className="mt-1 text-xs text-red-600">{imageError}</p>}
        </div>

        {image && (
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            <img src={image} alt="Banner preview" className="h-auto w-full object-cover" />
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Click Link" error={errors.link} htmlFor="bn-link" hint="Where clicking the banner opens">
            <Input
              id="bn-link"
              error={errors.link}
              placeholder="/products"
              {...register('link', {
                pattern: { value: /^(\/[^\s]*|https?:\/\/[^\s]+)$/, message: 'Start with / or https://' },
              })}
            />
          </Field>
          <Field label="Status" htmlFor="bn-status">
            <Select id="bn-status" options={['Active', 'Inactive']} {...register('status')} />
          </Field>
        </div>
      </form>
    </Modal>
  )
}
