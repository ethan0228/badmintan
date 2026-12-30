const fs = require('node:fs')
const validate = require('../analysis.js')
const draw = require('../overlay.js')
const [mode, path, duration, height] = process.argv.slice(2)
const data = validate(JSON.parse(fs.readFileSync(path, 'utf8')), Number(duration))
if (mode === 'check') process.exit(0)
if (!['LAB', 'LIVE'].includes(mode)) throw Error('Unknown overlay mode')

const {createCanvas, GlobalFonts} = require('@napi-rs/canvas')
const font = process.env.RALLY_FONT || '/System/Library/Fonts/STHeiti Medium.ttc'
if (!fs.existsSync(font) || !GlobalFonts.registerFromPath(font, 'RallyTC'))
  throw Error('請用 RALLY_FONT 指定可顯示繁體中文的字型檔')
const canvas = createCanvas(960, Number(height))
const c = canvas.getContext('2d')
for (const row of data.rows) {
  for (let f = Math.round(row.start * 30); f < Math.round(row.end * 30); f++) {
    c.clearRect(0, 0, canvas.width, canvas.height)
    draw(c, data, row, Math.max(row.start, f / 30), mode, i => i < 5, canvas.height)
    const bytes = canvas.data()
    for (let p = 0; p < bytes.length;) p += fs.writeSync(1, bytes, p, bytes.length - p)
  }
}
