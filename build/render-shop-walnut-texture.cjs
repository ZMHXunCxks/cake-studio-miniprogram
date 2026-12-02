// Generate a seamless, low-contrast walnut tile for the shop page background.
const Jimp = require('jimp')
const path = require('node:path')

const size = 256
const image = new Jimp(size, size, 0xff2b1d16)
const tau = Math.PI * 2
for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size
    const grain = 3.1 * Math.sin(tau * (v * 6 + .16 * Math.sin(tau * u * 2))) +
      1.45 * Math.sin(tau * (v * 27 + u * 3)) +
      .8 * Math.sin(tau * (v * 51 - u * 7))
    const fleck = .7 * Math.sin(tau * (u * 11 + v * 13))
    const shade = grain + fleck
    const r = Math.max(0, Math.min(255, Math.round(47 + shade * 1.25)))
    const g = Math.max(0, Math.min(255, Math.round(29 + shade * .78)))
    const b = Math.max(0, Math.min(255, Math.round(21 + shade * .52)))
    image.setPixelColor(Jimp.rgbaToInt(r, g, b, 255), x, y)
  }
}

const background = new Jimp(856, 1670, 0xff2b1d16)
for (let y = 0; y < 1670; y += size) {
  for (let x = 0; x < 856; x += size) background.composite(image, x, y)
}

Promise.all([
  background.quality(88).writeAsync(path.resolve(__dirname, '../miniprogram/images/shop/bakery-walnut-background.jpg'))
])
  .then(() => process.stdout.write('Rendered 856x1670 walnut shop backdrop\n'))
  .catch(error => { console.error(error); process.exitCode = 1 })
