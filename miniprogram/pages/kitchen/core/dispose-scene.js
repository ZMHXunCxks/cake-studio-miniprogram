function disposeScene(root, disposeTextures = false) {
  const resources = new Set()
  root.traverse(object => {
    if (object.geometry) resources.add(object.geometry)
    if (!object.material) return
    const materials = Array.isArray(object.material) ? object.material : [object.material]
    for (const material of materials) {
      resources.add(material)
      if (disposeTextures) {
        for (const key of ['map', 'alphaMap', 'bumpMap', 'normalMap']) {
          if (material[key]) resources.add(material[key])
        }
      }
    }
  })
  for (const resource of resources) resource.dispose()
  return resources
}

module.exports = { disposeScene }
