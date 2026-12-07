const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib')
const helper=path.resolve(__dirname,'../miniprogram/pages/kitchen/core/model-bytes.js')
assert.ok(fs.existsSync(helper),'缺少压缩模型读取入口')
const {readModelBytes}=require(helper)
async function main(){
 const packed=fs.readFileSync(path.resolve(__dirname,'../miniprogram/pages/kitchen/models/kitchen-kit.glb.br'))
 const original=fs.readFileSync(path.resolve(__dirname,'../miniprogram/pages/kitchen/models/kitchen-kit.glb'))
 assert.deepEqual(zlib.brotliDecompressSync(packed),original)
 let readPath
 const got=await readModelBytes({readCompressedFile(options){readPath=options.filePath;assert.equal(options.compressionAlgorithm,'br');const bytes=zlib.brotliDecompressSync(packed);options.success({data:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)})}})
 assert.equal(readPath,'/pages/kitchen/models/kitchen-kit.glb.br');assert.deepEqual(Buffer.from(got),original)
 await assert.rejects(readModelBytes({}),/压缩模型/)
 await assert.rejects(readModelBytes({readCompressedFile(o){o.fail({errMsg:'fixture read error'})}}),/fixture read error/)
 console.log(JSON.stringify({checks:4,sourceBytes:original.length,packedBytes:packed.length,lossless:true,realPackageAndDevice:'pending'}))
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
