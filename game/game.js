// 先创建唯一的上屏画布。其余纹理画布均为离屏资源。
const bootTime = Date.now()
const platform = require('./runtime/platform.js')
const display = require('./runtime/display.js')(platform,bootTime)
platform.start(display)
