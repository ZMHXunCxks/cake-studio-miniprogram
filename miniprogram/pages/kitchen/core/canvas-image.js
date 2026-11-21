function loadCanvasImage(canvas, url) {
  return new Promise((resolve, reject) => {
    const image = canvas.createImage()
    const timeout = setTimeout(() => finish(new Error('图片加载超时：' + url)), 8000)
    function finish(error) {
      clearTimeout(timeout)
      image.onload = image.onerror = null
      if (error) reject(error)
      else resolve(image)
    }
    image.onload = () => finish()
    image.onerror = () => finish(new Error('图片加载失败：' + url))
    try { image.src = url } catch (error) { finish(error) }
  })
}

module.exports = { loadCanvasImage }
