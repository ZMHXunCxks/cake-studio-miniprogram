/**
 * 自动编排：检测 P1/P2 通过 → 自动发 P3/P4 → 直到全 PASS 或超时
 * 用法：node build/supervise.cjs
 */
const { execSync } = require('child_process')
const path = require('path')

const ROOT = 'D:/软件/workb缓存/微信小程序'
const PY = 'C:/Users/ZMH/.workbuddy/binaries/python/envs/default/Scripts/python.exe'
const deadline = Date.now() + 45 * 60 * 1000
let sentP34 = false
let round = 0

function audit() {
  try {
    return execSync('node build/audit-final-look.cjs', { cwd: ROOT, encoding: 'utf8' })
  } catch (e) {
    return (e.stdout || '') + (e.stderr || '')
  }
}

function check(out) {
  return {
    p1: /PASS\s+P1/.test(out),
    p2beam: /PASS\s+P2 横梁/.test(out),
    p2lamp: /PASS\s+P2 吊灯/.test(out),
    p3: /PASS\s+P3 地板贴图/.test(out),
    p4: /PASS\s+P4 曝光/.test(out)
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function main() {
  while (Date.now() < deadline) {
    round++
    const out = audit()
    const s = check(out)
    const stamp = new Date().toLocaleTimeString('zh-CN', { hour12: false })
    console.log(`[${stamp}] P1=${s.p1} P2beam=${s.p2beam} P2lamp=${s.p2lamp} P3=${s.p3} P4=${s.p4}`)

    const p12done = s.p1 && s.p2beam && s.p2lamp
    const allDone = p12done && s.p3 && s.p4

    if (allDone) {
      console.log(`[${stamp}] ALL_PASS — 全部验收项通过`)
      process.exit(0)
    }

    if (p12done && (!s.p3 || !s.p4) && !sentP34) {
      console.log(`[${stamp}] P1/P2 passed, sending P3/P4 automatically...`)
      try {
        const r = execSync(`"${PY}" build/send-to-codex.py build/msg-P3P4.txt`, { cwd: ROOT, encoding: 'utf8' })
        console.log('  send result:', r.trim())
      } catch (e) {
        console.log('  send FAILED:', (e.message || '').slice(0, 120))
      }
      sentP34 = true
      await sleep(8000)
    }

    await sleep(20000)
  }
  console.log(`编排超时结束（round=${round}）`)
  process.exit(1)
}

main()
