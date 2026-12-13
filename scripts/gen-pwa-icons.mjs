// تولید آیکن‌های PWA از نشان «Z» پروژه با پس‌زمینهٔ گرادیان Liquid Glass
// خروجی: public/icons/icon-192.png, icon-512.png, icon-maskable-192.png, icon-maskable-512.png
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'

const OUT = 'public/icons'
mkdirSync(OUT, { recursive: true })

// مسیرهای نشان Z از public/logo.svg (نمای ۳۰×۳۰)
const zPaths = [
  'M15.47,7.1l-1.3,1.85c-0.2,0.29-0.54,0.47-0.9,0.47h-7.1V7.09C6.16,7.1,15.47,7.1,15.47,7.1z',
  'M24.3,7.1 L13.14,22.91 L5.7,22.91 L16.86,7.1 Z',
  'M14.53,22.91l1.31-1.86c0.2-0.29,0.54-0.47,0.9-0.47h7.09v2.33H14.53z',
]

function iconSvg(size, { logoScale }) {
  const s = (size * logoScale) / 30
  const offset = (size - 30 * s) / 2
  const r = Math.round(size * 0.225) // گوشه‌های گرد هم‌نسبت Liquid Glass
  const paths = zPaths
    .map(d => `<path transform="translate(${offset},${offset}) scale(${s})" d="${d}" fill="#ffffff"/>`)
    .join('\n    ')
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#6d97ff"/>
      <stop offset="0.45" stop-color="#4c78f6"/>
      <stop offset="1" stop-color="#2d54d4"/>
    </linearGradient>
    <linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.5"/>
      <stop offset="0.4" stop-color="#ffffff" stop-opacity="0.05"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${r}" fill="url(#bg)"/>
  <rect width="${size}" height="${Math.round(size * 0.5)}" rx="${r}" fill="url(#sheen)"/>
  <rect x="${size * 0.03}" y="${size * 0.03}" width="${size * 0.94}" height="${size * 0.94}" rx="${r * 0.92}" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="${Math.max(2, size * 0.008)}"/>
  ${paths}
</svg>`
}

async function render(size, logoScale, name) {
  const svg = Buffer.from(iconSvg(size, { logoScale }))
  const png = await sharp(svg).png().toBuffer()
  await sharp(png).resize(size, size).png().toFile(`${OUT}/${name}`)
  console.log(`OK ${OUT}/${name}`)
}

await render(512, 0.66, 'icon-512.png')
await render(192, 0.66, 'icon-192.png')
await render(512, 0.52, 'icon-maskable-512.png') // ناحیهٔ امن ماسک‌پذیر (لوگوی کوچک‌تر داخل ۸۰٪ مرکزی)
await render(192, 0.52, 'icon-maskable-192.png')
console.log('DONE')
