/** Renders the PNG app icons from public/icon.svg. */
import sharp from 'sharp'

for (const size of [180, 192, 512]) await sharp('public/icon.svg').resize(size).png().toFile(`public/icon-${size}.png`)
// Maskable icons may lose their outer fifth, so the mark is drawn smaller on the same background color.
const mark = await sharp('public/icon.svg').resize(400).png().toBuffer()
await sharp({ create: { width: 512, height: 512, channels: 3, background: '#050809' } })
  .composite([{ input: mark }])
  .png()
  .toFile('public/icon-512-maskable.png')
