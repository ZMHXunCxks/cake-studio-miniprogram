const path=require('node:path')
function assertCandidateOutput(outputDir,projectRoot){
 const relative=path.relative(path.join(projectRoot,'miniprogram'),path.resolve(outputDir))
 if(!relative||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative)))throw new Error('模型图必须输出到候选目录，禁止直接覆盖 miniprogram 生产资源')
}
module.exports={assertCandidateOutput}
