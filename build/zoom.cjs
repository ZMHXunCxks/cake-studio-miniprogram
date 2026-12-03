const path = require('path')
const Jimp = require(path.join(__dirname, 'node_modules', 'jimp'))

const [, , src, out, x, y, w, h] = process.argv
;(async () => {
  const img = await Jimp.read(src)
  const crop = img.clone().crop(+x, +y, +w, +h).resize(+w * 3, +h * 3)
  await crop.writeAsync(out)
  console.log('saved', out)
})()
