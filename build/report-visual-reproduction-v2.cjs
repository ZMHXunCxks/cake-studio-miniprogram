const fs=require('node:fs'),path=require('node:path')
const work='C:/Users/ZMH/Documents/ChatGPT/优化蛋糕项目/assets/visual-reproduction-v2'
const evidence='C:/Users/ZMH/Documents/ChatGPT/优化蛋糕项目/evidence-visual-reproduction-v2-20261203'
const differences=[
 '后墙颜色与渐变尚未逐像素匹配','窗光和枝叶投影采用候选近似，未还原原图具体形状','原叶片颜色已提取，枝条、盆与侧面仍不一致','上层架木纹与支撑曲线待精修','小陶罐竖向纹理和釉面待精修','大陶罐竖向纹理、盖沿和轮廓待精修','下层架厚度与支撑曲线待核对','玻璃彩糖罐透明反射、彩糖条形与构图待精修','圆粒罐填充、玻璃高光和轮廓待精修','纸袋折痕、褶皱和轮廓仍有差异','奶盒色块波浪边、折顶细节仍有差异','油瓶瓶肩、瓶塞与玻璃反射仍有差异','称料三枚、分蛋恢复四枚已处理，托槽与排列待视觉核对','左碗的碗沿、底圈与釉面待精修','秤碗的碗沿、底圈与尺寸待精修','秤的脚垫、按键形状和金属称台待精修','烤箱外壳圆角、玻璃、内部灯光与细节待精修','桌面仍为候选木纹，未还原原图显著纹理与光斑','刀刃朝向与切片坐标已修复；轮廓、铆点与投影仍待核对','转盘盘面厚度、柱与底座轮廓尚不一致','左抽屉面板木纹、把手与可见范围未一致','中抽屉面板木纹、把手与可见范围未一致','右抽屉面板木纹、把手与可见范围未一致','柜体框架、接缝与暗缝待精修'
]
const records=JSON.parse(fs.readFileSync(path.join(work,'reference-objects.json')))
records.forEach((r,i)=>{r.runtimeAssetPaths=['miniprogram/pages/kitchen/core/reference-kitchen.js'];r.evidencePaths=[path.join(evidence,'kitchen-reference-candidate.png')];r.status='notPassed';r.unresolvedDifferences=i<24?[differences[i]]:['整体构图已做初轮标定，UI、器物轮廓、光影与参考仍有明显差异；不满足完全还原']})
fs.writeFileSync(path.join(work,'reference-objects.json'),JSON.stringify(records,null,2)+'\n')
const reports=[]
for(const entry of fs.readdirSync(evidence,{withFileTypes:true}))if(entry.isDirectory()&&/^(full|custom)-flow-/.test(entry.name)){
 for(const f of fs.readdirSync(path.join(evidence,entry.name)).filter(f=>/^verification.*\.json$/.test(f))){const file=path.join(evidence,entry.name,f),r=JSON.parse(fs.readFileSync(file));reports.push({file,pass:r.pass,checks:r.checks.length,exceptions:r.exceptions.length,saveRestored:r.saveRestored,result:r.result})}
}
const report={plan:'v2.1',date:'2026-12-03',status:'inProgress/notAccepted',referenceCrops:4,generatedProductAssets:18,protectedArtworks:6,objects:records.length,objectVisualPassCount:0,device:'WeChat DevTools iPhone 12/13 Pro, 390x844, SDK3.18.0; real devices untested',flowReports:reports,remaining:['K01～K24与G01未达标，需要逐物件继续精修','商城字体、木纹、渐变与固定尺寸像素对照未通过','其他商品实际模型仍未全部升级到新展示图的质感','新模型正式构建归档及真机首次加载未核实','320x568短屏、iOS/Android真机、60秒性能尚未验证'],notes:['节点存在和回归通过不构成视觉还原通过','无自动Git提交、无推送、无更新现有Release','生成记录与母版保存在 assets/visual-reproduction-v2，不依赖临时目录']}
fs.writeFileSync(path.join(evidence,'implementation-status.json'),JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify(report,null,2))
