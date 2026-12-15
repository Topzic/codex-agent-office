// Run with Node after generating the sheets. The HTML can be opened from disk
// or copied elsewhere without the app, a server or an internet connection.
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const names = ['Gia', 'Luca', 'Maya', 'June', 'Remy', 'Ben', 'Arun', 'Ada', 'Rowan', 'Theo']
const root = new URL('../', import.meta.url)
const read = (path, encoding = 'utf8') => readFile(new URL(path, root), encoding)
const sheets = {}
for (const name of names) {
  const path = 'public/characters/' + name.toLowerCase() + '-walk.png'
  sheets[name] = 'data:image/png;base64,' + await read(path, 'base64')
}
const font = async name => {
  const path = 'node_modules/@fontsource/' + name + '/files/' + name + '-latin-600-normal.woff2'
  return '@font-face{font-family:' + name + ';font-weight:600;src:url(data:font/woff2;base64,' + await read(path, 'base64') + ')}'
}

// Render the lake on its own pixel grid. Keep it separate from the sprites so
// the reviewer sees their original pixels and can save transparent sheets.
function lake(width) {
  const sky = document.createElement('canvas')
  sky.width = width
  sky.height = 168
  const c = sky.getContext('2d')
  function rect(color, x, y, w, h) {
    c.fillStyle = color
    c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
  }
  let seed = 1877
  const random = n => (seed = seed * 16807 % 2147483647) % n
  rect('#f9dfb3', 0, 0, width, 108)
  rect('#fbe9c4', 0, 39, width, 60)
  const sun = Math.floor(width * .75)
  for (let y = -16; y <= 16; y++) {
    const x = Math.round(Math.sqrt(256 - y * y))
    rect('#fff9d9', sun - x, 24 + y, x * 2 + 1, 1)
  }
  for (let i = 0; i < width / 63; i++) {
    const x = random(width), y = random(35) + 5
    rect('#fff0ce', x - 22, y, 45, 2)
    rect('#fff0ce', x - 9, y - 3, 19, 4)
    rect('#fff0ce', x - 1, y - 5, 8, 3)
    rect('#fff0ce', x - 27, y + 4, 14, 1)
  }
  function pine(color, x, bottom, h) {
    rect(color, x, bottom - h, 1, h)
    for (let i = 3; i < h - 2; i++) {
      const r = Math.floor(i * .24 - i % Math.ceil(h / 5) * .16)
      rect(color, x - r, bottom - h + i, 2 * r + 1, 1)
    }
  }
  for (let x = 0; x < width; x++) {
    const edge = Math.pow(Math.abs(2 * x / width - 1), 3)
    const ridge = 59 + 8 * Math.sin(x / 39) + 4 * Math.sin(x / 13) - 22 * edge
    rect('#d3cdb2', x, ridge, 1, 107 - ridge)
    const hill = 80 - 27 * edge + 5 * Math.sin(x / 22)
    rect('#a9bda5', x, hill, 1, 107 - hill)
  }
  for (let x = 0; x < width; x += 4) {
    const hill = 80 - 27 * Math.pow(Math.abs(2 * x / width - 1), 3) + 5 * Math.sin(x / 22)
    pine('#a9bda5', x, hill + 5, 8 + random(12))
  }
  for (let i = 0; i < width; i += 5) {
    const edge = Math.pow(Math.abs(2 * i / width - 1), 4)
    pine('#78a397', i, 102, 9 + random(13) + Math.round(edge * (21 + random(31))))
  }
  rect('#88c2b4', 0, 100, width, 32)
  rect('#afe1c8', 0, 101, width, 2)
  for (let i = 0; i < width / 3; i++) {
    const x = random(width)
    rect(Math.abs(x - sun) < 22 ? '#fff2c3' : '#b8dcc0', x, 104 + random(25), 2 + random(14), 1)
  }
  for (const y of [130, 140, 153, 167]) {
    rect('#c49368', 0, y, width, 1)
    rect('#f7d8a3', 0, y + 1, width, 1)
    rect('#e9c293', 0, y + 2, width, 12)
    for (let x = random(120); x < width; x += 120) rect('#cd9b70', x, y + 1, 1, 13)
    for (let i = 0; i < width / 17; i++) rect('#deb484', random(width), y + 3 + random(6), 3 + random(29), 1)
  }
  return 'url(' + sky.toDataURL() + ')'
}

async function preview(sources) {
  const get = id => document.getElementById(id)
  const stage = get('stage'), picker = get('character'), scrub = get('frame')
  const cast = Object.keys(sources).slice(0, 8)
  const directions = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest']
  const images = {}
  await Promise.all(Object.entries(sources).map(async ([name, source]) => {
    const image = new Image()
    image.src = source
    await image.decode()
    images[name] = image
  }))

  let facing = 3, frame = 0, timer
  const cells = cast.map(() => {
    const button = document.createElement('button')
    button.innerHTML = '<canvas width="128" height="128"></canvas><span></span>'
    stage.append(button)
    return button
  })
  const directionsMenu = directions.map((label, index) => {
    const button = document.createElement('button')
    button.title = label
    button.setAttribute('aria-label', label)
    button.innerHTML = '<svg viewBox="0 0 20 20" style="transform:rotate(' + index * 45 + 'deg)"><path d="M10 17V3m-6 6 6-6 6 6"/></svg>'
    button.onclick = () => show('', index)
    get('compass').append(button)
    return button
  })

  function paint(index) {
    frame = (index + 8) % 8
    scrub.value = String(frame)
    get('count').textContent = '0' + (frame + 1) + ' / 08'
    cells.forEach((cell, i) => {
      const ctx = cell.firstChild.getContext('2d')
      ctx.clearRect(0, 0, 128, 128)
      ctx.drawImage(images[picker.value || cast[i]], frame * 128, (picker.value ? i : facing) * 128, 128, 128, 0, 0, 128, 128)
    })
  }
  function show(name, direction = facing) {
    picker.value = name
    facing = direction
    get('angles').hidden = !!name
    get('individual').hidden = !name
    get('facing').textContent = directions[facing]
    if (name) {
      get('save').href = sources[name]
      get('save').download = name.toLowerCase() + '-walk.png'
    }
    directionsMenu.forEach((button, i) => button.setAttribute('aria-pressed', String(i === facing)))
    cells.forEach((cell, i) => {
      const label = name ? directions[i] : cast[i]
      cell.lastChild.textContent = label
      cell.title = name ? 'View everyone facing ' + label.toLowerCase() : 'View all directions for ' + label
      cell.onclick = () => name ? show('', i) : show(cast[i])
    })
    get('hint').textContent = name ? 'Select a direction to compare the lineup.' : 'Select a character to see all eight directions.'
    paint(frame)
  }
  function playback(play) {
    clearInterval(timer)
    timer = play ? setInterval(() => paint(frame + 1), 1000 / Number(get('speed').value)) : undefined
    get('toggle').classList.toggle('paused', !play)
    get('toggle').lastChild.textContent = play ? 'Pause' : 'Play'
  }
  picker.onchange = () => show(picker.value)
  get('back').onclick = () => show('')
  get('toggle').onclick = () => playback(!timer)
  get('speed').onchange = () => playback(!!timer)
  scrub.oninput = () => { playback(false); paint(Number(scrub.value)) }
  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.tagName === 'SELECT') return
    if (e.code === 'Space' && e.target.tagName !== 'BUTTON') {
      e.preventDefault()
      if (!e.repeat) playback(!timer)
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      playback(false)
      paint(frame + (e.key === 'ArrowRight' ? 1 : -1))
    }
  })
  new ResizeObserver(() => {
    const width = Math.round(128 * stage.clientWidth / cells[0].firstChild.clientWidth)
    if (width > 0) stage.style.setProperty('--lake', lake(width))
  }).observe(stage)
  show('')
  playback(!matchMedia('(prefers-reduced-motion: reduce)').matches)
}

const options = people => people.map(name => '<option>' + name + '</option>').join('')
const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Walk cycles · Pinewater Studio</title>
<!-- ${await read('node_modules/@fontsource/dm-sans/LICENSE')}
${await read('node_modules/@fontsource/pixelify-sans/LICENSE')} -->
<style>
${await font('pixelify-sans')}
${await font('dm-sans')}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;background:#f5f1e6;color:#173f37;font:600 15px/1.4 dm-sans,sans-serif}
main,.bar{width:min(92%,1440px);margin:auto}
header{background:#153b33;color:#fff6de}
.bar,.logo,.tools,#angles,#individual,.controls,footer,.view{display:flex;align-items:center;gap:16px}
.bar,.tools,footer{justify-content:space-between}
.bar{min-height:70px;font-size:14px;color:#bfdacf}
.logo{gap:10px;color:#fff6de;font:600 26px/1 pixelify-sans,monospace;letter-spacing:-.6px}
.logo svg{width:32px;height:36px;stroke:none}
.tools{margin:clamp(24px,5vh,66px) 0 22px;flex-wrap:wrap}
h1{font:600 clamp(32px,3.1vw,50px)/1 pixelify-sans,monospace;letter-spacing:-1.5px;margin:0}
svg{display:block;width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
button,select,a{cursor:pointer;font:inherit;color:inherit;border:0;display:inline-flex;align-items:center;justify-content:center;gap:8px;background:none;text-decoration:none;padding:0;border-radius:8px;touch-action:manipulation}
button:focus-visible,select:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid #b4651f;outline-offset:3px;z-index:2}
select,#individual>*{height:42px;padding:0 12px;border:1px solid #c5cbbd;background:#fffcf3}
select:hover,#individual>*:hover{border-color:#346a57}
#character{min-width:165px}
#facing{font-size:14px}
#compass{display:flex;gap:2px;background:#e3e4d7;border-radius:10px;padding:4px}
#compass button{width:36px;height:36px}
#compass button:hover{background:#fffcf3}
#compass button[aria-pressed=true],#toggle{background:#205747;color:#fffdf2}
#stage{--size:256px;--lake-height:calc(var(--size)*1.3125);--row:calc(var(--lake-height) + 62px);
  display:grid;grid-template-columns:repeat(8,1fr);overflow:hidden;border-radius:16px 16px 0 0;
  background:var(--lake) 0 0/100% var(--lake-height) no-repeat,var(--lake) 0 var(--row)/100% var(--lake-height) no-repeat,#fffaf0;
  image-rendering:pixelated}
#stage button{position:relative;height:var(--row);border-radius:0;font-size:18px;min-width:0}
#stage button:focus-visible{outline-offset:-4px}
#stage button:hover{background:#fffff12e}
#stage button:hover span{text-decoration:underline;text-underline-offset:5px}
#stage span{position:absolute;top:var(--lake-height);bottom:0;display:grid;place-items:center}
#stage button::before{content:"";position:absolute;top:calc(var(--size)*1.125);width:calc(var(--size)*.5);height:calc(var(--size)*.08);background:radial-gradient(ellipse,#623c2361 8%,#623c233b 58%,transparent 72%)}
#stage canvas{width:var(--size);height:var(--size);position:absolute;top:calc(var(--size)*.21);left:50%;transform:translateX(-50%);pointer-events:none}
.controls{background:#fffaf0;border-radius:0 0 16px 16px;border-top:1px solid #dfddce;padding:20px 26px;gap:24px}
#toggle{height:44px;min-width:108px}
#toggle:hover{background:#163f34}
#toggle svg{fill:currentColor;stroke:none}
#toggle.paused .pause,#toggle:not(.paused) .play{display:none}
#frame{flex:1;min-width:0;margin:0;height:32px;cursor:pointer;accent-color:#21664e}
#count{font-variant-numeric:tabular-nums;white-space:nowrap}
footer{margin:18px 0;color:#49685e;font-size:14px}
kbd{font:inherit;font-size:12px;border:1px solid #c3cbbf;padding:2px 6px;border-radius:4px;margin:0 1px}
@media(max-width:1180px){#stage{--size:192px}.bar,main{width:94%}}
@media(max-width:960px){
  #stage{grid-template-columns:repeat(4,1fr);--size:256px;--row:calc(var(--lake-height) + 48px)}
  .tools{margin:20px 0 16px}.view{width:100%;justify-content:space-between}#angles,#individual{width:100%;justify-content:center}
  .keys{display:none}
}
@media(max-width:610px){
  #stage{--size:192px;--row:calc(var(--lake-height) + 40px)}#stage button{font-size:14px}
  .bar{min-height:52px;font-size:12px}.logo{font-size:20px;gap:5px}.logo svg{width:24px;height:28px}
  .tools{gap:12px}h1{font-size:30px}#character{min-width:0}
  #facing{display:none}#compass{width:100%;justify-content:space-around}
  .controls{padding:12px;gap:10px}#toggle{min-width:42px;font-size:0;gap:0}#count{font-size:13px}
  select{padding:0 7px;font-size:14px}footer{justify-content:center;text-align:center;font-size:13px}
}
@media(max-width:460px){#stage{--size:128px}#stage button{font-size:13px}#individual{gap:8px;font-size:14px}}
@media(max-width:360px){.bar>span:last-child{display:none}#stage button{font-size:11px}h1{font-size:25px}}
</style>
</head>
<body>
<header><div class="bar"><span class="logo">
  <svg viewBox="0 0 32 36" aria-hidden="true">
    <path fill="#ffd08b" d="M21 2h7v2h2v7h-2v2h-7v-2h-2V4h2z"/>
    <path fill="#a6e0ad" d="M10 0h3v4h2v4h2v3h-2v3h3v3h2v3h-3v3h4v3H2v-3h3v-3H2v-3h2v-3h3v-3H5V8h3V4h2z"/>
    <path fill="#8dcfc0" d="M0 29h32v2H0zm6 4h17v2H6z"/>
  </svg>Pinewater Studio</span><span>128 × 128 px &nbsp;·&nbsp; 8 frames</span>
</div></header>
<main>
  <div class="tools">
    <div class="view"><h1>Walk cycles</h1>
      <select aria-label="Character" id="character"><option value="">New lineup</option>
        <optgroup label="New characters">${options(names.slice(0, 8))}</optgroup>
        <optgroup label="Original characters">${options(names.slice(8))}</optgroup>
      </select>
    </div>
    <div id="angles"><span id="facing"></span><div id="compass" role="group" aria-label="Facing direction"></div></div>
    <div id="individual" hidden>
      <button id="back"><svg viewBox="0 0 20 20"><path d="M16 10H4m6-6-6 6 6 6"/></svg>Lineup</button>
      <a id="save"><svg viewBox="0 0 20 20"><path d="M10 2v10m-4-4 4 4 4-4M3 13v4h14v-4"/></svg>Save sheet</a>
    </div>
  </div>
  <div id="stage"></div>
  <div class="controls">
    <button id="toggle"><svg viewBox="0 0 20 20" aria-hidden="true"><path class="play" d="M5 2v16l12-8z"/><path class="pause" d="M4 3h4v14H4zm8 0h4v14h-4z"/></svg>Pause</button>
    <input id="frame" type="range" min="0" max="7" value="0" aria-label="Frame">
    <span id="count">01 / 08</span>
    <select id="speed" aria-label="Playback speed"><option value="4">4 fps</option><option value="8" selected>8 fps</option><option value="12">12 fps</option></select>
  </div>
  <footer><span id="hint"></span><span class="keys"><kbd>Space</kbd> Play or pause &nbsp; &nbsp; <kbd>←</kbd><kbd>→</kbd> Step through frames</span></footer>
</main>
<script>
${lake}
(${preview})(${JSON.stringify(sheets)})
</script>
</body>
</html>`
await mkdir(new URL('review/characters/', root), { recursive: true })
await writeFile(new URL('review/characters/index.html', root), page)
