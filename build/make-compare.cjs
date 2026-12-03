// 生成参考图 vs 当前实现的并排对比图
const Jimp = require('jimp')
const path = require('path')

const REF = 'D:/软件/workb缓存/微信小程序/docs/visuals/home-style-v1.1/kitchen-concept.png'
const CUR = process.argv[2] || 'D:/软件/workb缓存/微信小程序/build/m1-kitchen-v4.png'
const OUT = process.argv[3] || 'D:/软件/workb缓存/微信小程序/build/m1-compare.png'
const H = 900

;(async () => {
  const ref = await Jimp.read(REF)
  const cur = await Jimp.read(CUR)
  ref.resize(Jimp.AUTO, H)
  cur.resize(Jimp.AUTO, H)
  const gap = 24
  const img = new Jimp(ref.bitmap.width + cur.bitmap.width + gap * 3, H + gap * 2, 0x1a1310ff)
  img.composite(ref, gap, gap)
  img.composite(cur, ref.bitmap.width + gap * 2, gap)
  await img.writeAsync(OUT)
  console.log('saved', OUT, img.bitmap.width + 'x' + img.bitmap.height)
})()
