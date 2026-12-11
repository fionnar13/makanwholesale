'use client'
// هوک تشخیص پوستهٔ فعال — «liquid» یا «classic»
// منبع حقیقت: data-lg روی <html> که App.tsx (دکمهٔ قطرهٔ هدر) ست می‌کند.
// با MutationObserver تغییر لحظه‌ای پوسته (بدون reload) هم دیده می‌شود،
// تا کامپوننت‌هایی که کلاس‌های lg-* می‌پوشانند (Tabs/StatCard/Ring)
// فقط زیر پوستهٔ Liquid فعال شوند و پوستهٔ کلاسیک دست‌نخورده بماند.
import { useEffect, useState } from 'react'

export function useLgSkin(): boolean {
  const [isLg, setIsLg] = useState(false)

  useEffect(() => {
    const root = document.documentElement
    const update = () => setIsLg(root.dataset.lg === 'on')
    update()
    const obs = new MutationObserver(update)
    obs.observe(root, { attributes: true, attributeFilter: ['data-lg'] })
    return () => obs.disconnect()
  }, [])

  return isLg
}
