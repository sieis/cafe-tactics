import {
  STATIONS, UPGRADES, GOALS, JOBS, JOB_UNLOCK, advance, brew, brewValue, buyStation, buyUpgrade, changeJob,
  completeOrder, createGame, goalIndex, income, orderReward, orderTier, stationCost, stationRate,
} from './game.js'
import { initAmbience } from './ambience.js'
import { playSound, setMusic, setSound, unlockAudio } from './audio.js'

const $ = selector => document.querySelector(selector)
const icon = name => `<img src="assets/icons/${name}.png" alt="">`
const coin = '<img class="coin" src="assets/icons/coin.png" alt="coins">'
const short = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3, roundingMode: 'floor' })
const format = value => value >= 10000 ? short.format(value) : Math.floor(value).toLocaleString('en')
const exact = value => Math.floor(value).toLocaleString('en')
const rateText = value => value >= 10000 ? format(value) : value.toLocaleString('en')
const plural = n => n === 1 ? 'coin' : 'coins'

const SAVE = 'cafe-tactics-v1'
let saved, lastSave
try {
  lastSave = localStorage.getItem(SAVE)
  saved = JSON.parse(lastSave)
} catch { /* Start fresh if storage is unavailable. */ }
let game = createGame(saved?.game)
let lastTick = Number.isFinite(saved?.time) ? saved.time : Date.now()
const settings = {
  music: saved?.settings?.music === true,
  sound: saved?.settings?.sound !== false,
  motion: saved?.settings?.motion ?? !matchMedia('(prefers-reduced-motion: reduce)').matches,
}
const animate = initAmbience($('canvas'))
const dialog = $('dialog')
const rows = $('.rows')
const brewButton = $('#brew')
let upgrading = false
let goal = goalIndex(game)
let notified = false

function save() {
  try {
    // A background tab can wake up before its queued storage event arrives.
    if (lastSave !== localStorage.getItem(SAVE)) return
    const data = JSON.stringify({ game, time: lastTick, settings })
    localStorage.setItem(SAVE, data)
    lastSave = data
  } catch {
    if (!notified) toast('Storage unavailable. This shift won’t be saved.')
    notified = true
  }
}

function tick() {
  const now = Date.now()
  const earned = advance(game, (now - lastTick) / 1000)
  lastTick = now
  return earned
}

let toastTimer
function toast(message, duration = 2800) {
  const node = $('.toast')
  node.textContent = message
  node.classList.add('visible')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => node.classList.remove('visible'), duration)
}

function pop(markup, x, y) {
  if (!settings.motion) return
  const node = document.createElement('span')
  node.className = 'pop'
  node.style.left = x + '%'
  node.style.top = y + '%'
  node.innerHTML = markup
  $('#effects').append(node)
  node.onanimationend = () => node.remove()
}

const stationIcons = ['pour', 'espresso', 'milk', 'roast', 'tech']
const upgradeIcons = ['grinder', 'water', 'notes', 'flight', 'microlot']

function showShop(upgrades) {
  upgrading = upgrades
  $('#stations').setAttribute('aria-pressed', !upgrades)
  $('#upgrades').setAttribute('aria-pressed', upgrades)
  const catalog = upgrades ? UPGRADES : STATIONS
  const icons = upgrades ? upgradeIcons : stationIcons
  rows.innerHTML = catalog.map((item, i) => `
    <button class="row" data-index="${i}">
      ${icon(icons[i])}
      <span class="item">
        <span class="item-name">${item.name}</span>
        <span class="detail"></span>
      </span>
      <span class="cost"></span>
    </button>`).join('')
  refreshShop()
}

function refreshShop() {
  const catalog = upgrading ? UPGRADES : STATIONS
  catalog.forEach((item, i) => {
    const row = rows.children[i]
    const owned = upgrading && game.upgrades[i]
    const price = upgrading ? item.cost : stationCost(game, i)
    row.querySelector('.cost').innerHTML = owned ? 'Owned' : coin + format(price)
    row.disabled = owned
    row.classList.toggle('owned', owned)
    row.dataset.price = price
    const detail = row.querySelector('.detail')
    if (upgrading) {
      detail.textContent = item.description
      row.title = item.flavor
      row.setAttribute('aria-label', `${item.name}. ${item.description}. ${owned ? 'Owned' : exact(price) + ' coins'}`)
    } else {
      const level = game.levels[i]
      const rate = stationRate(game, i)
      const gain = stationRate(game, i, level + 1) - rate
      detail.innerHTML = `<span class="level">Lv. ${level}</span><strong>+${rateText(gain)}/sec</strong>`
      row.title = `${item.description}\nEarning ${rateText(rate)} per second. Next level adds ${rateText(gain)} for ${exact(price)} coins.`
      row.setAttribute('aria-label', `${item.name}, level ${level}. Add ${rateText(gain)} per second for ${exact(price)} coins`)
    }
  })
  $('#value').textContent = '+' + format(brewValue(game))
  $('#rate').textContent = '+' + rateText(income(game))
  $('#job span').textContent = JOBS[game.job]?.name ?? 'Choose job'
  update()
}

function update() {
  const balance = format(game.coins)
  if ($('#coins').textContent !== balance) $('#coins').textContent = balance
  $('.balance').title = `${exact(game.coins)} coins · +${income(game).toLocaleString('en')} per second`
  for (const row of rows.children) {
    row.classList.toggle('can-buy', !row.disabled && game.coins >= Number(row.dataset.price))
  }
  $('#upgrades').classList.toggle('ready', UPGRADES.some((item, i) => !game.upgrades[i] && item.cost <= game.coins))
  $('#stations').classList.toggle('ready', STATIONS.some((_, i) => stationCost(game, i) <= game.coins))
  $('#order').hidden = Date.now() < game.orderReadyAt
  $('#job').hidden = game.earned < JOB_UNLOCK
  const next = goalIndex(game)
  if (goal < next) {
    playSound('goal')
    if (next === 1) toast('First sale! Buy a Pour-over to brew automatically.')
    else if (next === 2) toast('Dialed in! Choose a job for your barista.')
    else toast(`Goal complete! ${GOALS[next - 1].name}`)
    goal = next
    if (next === GOALS.length) showWin()
  }
  const current = GOALS[next]
  const name = current?.name ?? 'Shift complete!'
  const count = format(game.earned) + (current ? ' / ' + format(current.target) : '')
  if ($('#target').textContent !== name) $('#target').textContent = name
  if ($('#count').textContent !== count) $('#count').textContent = count
  $('.meter span').style.width = (current ? game.earned / current.target * 100 : 100) + '%'
  if (dialog.open && $('#job-timer')) updateJobs()
  if (dialog.open && $('#lifetime')) {
    $('#lifetime').textContent = exact(game.earned)
    dialog.querySelectorAll('.milestone').forEach((line, i) => {
      line.classList.toggle('active', i === goal)
      line.classList.toggle('complete', i < goal)
    })
  }
}

$('#stations').onclick = () => { playSound('click'); showShop(false) }
$('#upgrades').onclick = () => { playSound('click'); showShop(true) }
rows.onclick = event => {
  const row = event.target.closest('.row')
  if (!row) return
  const i = Number(row.dataset.index)
  tick()
  const item = upgrading ? UPGRADES[i] : STATIONS[i]
  const purchase = upgrading ? buyUpgrade : buyStation
  if (!purchase(game, i)) {
    const missing = Math.ceil(Number(row.dataset.price) - game.coins)
    toast(`${item.name} needs ${exact(missing)} more ${plural(missing)}.`)
    playSound('click')
    return
  }
  playSound('buy')
  refreshShop()
  save()
  pop(icon((upgrading ? upgradeIcons : stationIcons)[i]), 50, 47)
  toast(upgrading ? `${item.name}! ${item.flavor}` : `${item.name} Lv. ${game.levels[i]} · ${item.description}`)
}

let hold
function makeCoffee() {
  tick()
  const amount = brew(game)
  playSound('brew')
  pop('+' + format(amount) + coin, 41 + Math.random() * 18, 70)
  update()
  save()
}
function startBrewing() {
  if (hold || dialog.open) return
  brewButton.classList.add('down')
  hold = setInterval(makeCoffee, 250)
  makeCoffee()
}
function stopBrewing() {
  clearInterval(hold)
  hold = null
  brewButton.classList.remove('down')
}
brewButton.onpointerdown = event => {
  if (event.button !== 0 || !event.isPrimary) return
  brewButton.setPointerCapture(event.pointerId)
  startBrewing()
}
brewButton.onlostpointercapture = stopBrewing
brewButton.oncontextmenu = event => event.preventDefault()
brewButton.onclick = event => { if (!event.detail) makeCoffee() }
// Space activates controls reached by Tab, but still brews after mouse purchases.
let navigating = false
document.addEventListener('pointerdown', () => { navigating = false })
document.addEventListener('keydown', event => {
  if (event.key === 'Tab') navigating = true
  if (event.code !== 'Space' || dialog.open || event.altKey || event.ctrlKey || event.metaKey) return
  if (navigating && event.target.matches('button') && event.target !== brewButton) return
  event.preventDefault()
  if (!event.repeat) startBrewing()
})
document.addEventListener('keyup', event => { if (event.code === 'Space') stopBrewing() })
window.addEventListener('blur', stopBrewing)

const quotes = [
  '“I’m getting notes of peach, jasmine, and financial instability.”',
  '“We only serve single origin. Even the water has a backstory.”',
  '“The Wi-Fi password is anaerobicfermentation. All lowercase.”',
  '“We’ve been dialing in this espresso since Tuesday.”',
  '“The flat white is the small latte. Please don’t tell anyone.”',
  '“I brought my own cup. And grinder. And beans.”',
]
let quote = 0
function nextQuote() {
  $('#quote').textContent = quotes[quote++ % quotes.length]
}
$('#reader').onclick = () => {
  nextQuote()
  toast($('#quote').textContent, 4000)
  playSound('click')
}
$('#cat').onclick = () => {
  playSound('click')
  pop('<svg><use href="#heart"/></svg>', 8, 56)
  toast('Purr-over. No milk, please.')
}
$('#barista').onclick = () => {
  if (game.earned >= JOB_UNLOCK) return showJobs()
  playSound('click')
  toast(income(game) ? 'Earn 150 coins to pick my job for the shift!' : 'Hold Brew Coffee, then spend 10 coins on a Pour-over!')
}

function modal(title, body) {
  stopBrewing()
  $('#dialog-title').textContent = title
  $('.content').innerHTML = body
  if (!dialog.open) dialog.showModal()
}

function updateJobs() {
  const seconds = Math.max(0, Math.ceil((game.jobReadyAt - Date.now()) / 1000))
  $('#job-timer').textContent = seconds
    ? `You can change jobs in ${seconds}s.`
    : 'Pick one specialty. You can switch once a minute.'
  dialog.querySelectorAll('.job').forEach((button, index) => {
    button.disabled = seconds > 0 || index === game.job
    button.setAttribute('aria-pressed', index === game.job)
  })
}

function showJobs() {
  playSound('click')
  const icons = ['pour', 'espresso', 'flight']
  modal('Barista jobs', `
    <p id="job-timer"></p>
    ${JOBS.map((job, i) => `
      <button class="row job">
        ${icon(icons[i])}
        <span><span class="item-name">${job.name}</span><span class="detail">${job.description}</span></span>
      </button>`).join('')}`)
  updateJobs()
  dialog.querySelectorAll('.job').forEach((button, index) => {
    button.onclick = () => {
      tick()
      if (!changeJob(game, index, lastTick)) return
      dialog.close()
      refreshShop()
      save()
      playSound('buy')
      toast(`${JOBS[index].name} · ${JOBS[index].description}`)
    }
  })
}
$('#job').onclick = showJobs

$('.dismiss').onclick = () => dialog.close()
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return
  const bounds = dialog.getBoundingClientRect()
  if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close()
})

$('#guide').onclick = () => {
  playSound('click')
  modal('Barista handbook', `
    <p><strong>Brew coffee.</strong> Click or hold the gold button, or hold Space, for ${format(brewValue(game))} ${plural(brewValue(game))} per cup.</p>
    <p><strong>Automate.</strong> Spend your first 10 coins on a Pour-over. Stations earn coins every second, even while you’re away for up to 8 hours.</p>
    <p><strong>Build your bar.</strong> Green prices mean you can buy. Each station shows the income added by its next level. Output doubles at level 5 and triples at 10.</p>
    <p><strong>Pick upgrades.</strong> One-time purchases boost your brews or multiply station earnings.</p>
    <p><strong>Choose a job.</strong> At 150 total coins, specialize in hand brewing, station income or tips. Tap the barista to change jobs.</p>
    <p><strong>Serve regulars.</strong> Tap a coffee bubble and ${settings.motion ? 'time your shot' : 'match the recipe'} for a tip. A new order arrives 45 seconds later.</p>
    <p><strong>Finish the shift.</strong> Earn 15 million coins in total. Spending doesn’t set back your goals. Tap the star to see them all.</p>
  `)
}

function applySettings() {
  setMusic(settings.music)
  setSound(settings.sound)
  $('#toggle-music').setAttribute('aria-pressed', settings.music)
  $('#toggle-music').title = settings.music ? 'Turn music off' : 'Turn music on'
  document.body.classList.toggle('no-motion', !settings.motion)
  animate(settings.motion)
  if (!settings.motion) $('#effects').replaceChildren()
}
function changeSetting(key) {
  settings[key] = !settings[key]
  applySettings()
  unlockAudio()
  playSound('click')
  save()
}
$('#toggle-music').onclick = () => changeSetting('music')
$('#settings').onclick = () => {
  playSound('click')
  const labels = { sound: 'Sound effects', music: 'Café music', motion: 'Animations' }
  modal('Settings', Object.entries(labels).map(([key, name]) => `
    <div class="line">${name}<button aria-label="${name}" aria-pressed="${settings[key]}" data-setting="${key}">
      ${settings[key] ? 'On' : 'Off'}
    </button></div>`).join('') + `
    <p class="line">${notified ? 'Saving unavailable in this browser.' : 'Progress saves automatically in this browser.'}</p>
    <button class="reset">Reset progress</button>`)
  for (const toggle of dialog.querySelectorAll('[data-setting]')) {
    toggle.onclick = () => {
      const key = toggle.dataset.setting
      changeSetting(key)
      toggle.setAttribute('aria-pressed', settings[key])
      toggle.textContent = settings[key] ? 'On' : 'Off'
    }
  }
  $('.reset').onclick = () => {
    modal('Start over?', `<p>This will erase all your coins, stations, upgrades and goals in this browser. You can’t undo it.</p>
      <button class="gold" id="cancel">Keep playing</button><button class="reset">Erase this shift</button>`)
    $('#cancel').onclick = () => dialog.close()
    $('#cancel').focus()
    $('.reset').onclick = () => {
      game = createGame()
      lastTick = Date.now()
      goal = 0
      showShop(false)
      save()
      dialog.close()
      toast('A fresh pot. A fresh start.')
    }
  }
}

$('#goal').onclick = () => {
  playSound('click')
  modal('Shift goals', `
    <p>Every coin you earn counts, even after you spend it.</p>
    ${GOALS.map(({name, target}, i) => `
      <div class="line milestone">
        <span>${name}</span>
        <span class="count">${exact(target)} ${coin}</span>
      </div>`).join('')}
    <div class="line">Total earned<span class="count"><span id="lifetime"></span> ${coin}</span></div>
    <div class="line">Hand brews<span>${exact(game.brews)}</span></div>
    <div class="line">Special orders<span>${exact(game.orders)}</span></div>`)
  update()
}

function showWin() {
  if (goal < GOALS.length) return
  if (dialog.open) {
    dialog.addEventListener('close', showWin, { once: true })
    return
  }
  modal('Shift complete!', `
    <img class="big" src="assets/icons/star.png" alt="">
    <p><strong>Third wave icon!</strong> You earned 15 million coins. A local magazine just called your tap water “a revelation.”</p>
    <p>You brewed ${exact(game.brews)} cups by hand and served ${exact(game.orders)} special orders. Your café is still open.</p>
    <button class="gold" id="continue">Keep brewing</button>`)
  $('#continue').onclick = () => dialog.close()
}

const orders = [
  '“Can you pull a shot that tastes like a peach, but emotionally?”',
  '“I’d like a double. No bitterness. I’m bringing my own.”',
  '“Something with a long finish. I have nowhere to be.”',
  '“Do you have anything more single origin?”',
  '“Just a regular espresso. From the north slope, obviously.”',
]

function serveOrder(accuracy) {
  tick()
  const bonus = completeOrder(game, accuracy, lastTick)
  const rating = ['Still drinkable', 'Good shot', 'Perfect shot'][orderTier(accuracy)]
  $('#instructions').textContent = `${rating}! +${bonus.toLocaleString('en')} coins`
  $('#pull').textContent = 'Back to café'
  $('#pull').hidden = false
  $('#pull').onclick = () => dialog.close()
  $('#pull').focus()
  playSound('buy')
  update()
  save()
}

$('#order').onclick = () => {
  if (game.orderReadyAt > Date.now()) return
  playSound('click')
  const tip = orderReward(game, 2).toLocaleString('en')
  // With animations disabled, solve a brew ratio without a moving target or a timer.
  if (!settings.motion) {
    const dose = 16 + game.orders % 5
    const yields = [dose, dose * 3]
    yields.splice(Math.floor(Math.random() * 3), 0, dose * 2)
    modal('Special order', `
      <p class="order-text">${orders[game.orders % orders.length]}</p>
      <p id="instructions" role="status">Our recipe calls for two grams of espresso out for each gram of coffee in. Pick the yield for ${dose} g of coffee to earn ${tip} coins.</p>
      <div class="choices">${yields.map(g => `<button class="gold">${g} g</button>`).join('')}</div>
      <button class="gold" id="pull" hidden></button>`)
    dialog.querySelectorAll('.choices button').forEach((button, index) => {
      button.onclick = () => {
        $('.choices').remove()
        serveOrder(yields[index] === dose * 2 ? 1 : 0)
      }
    })
    return
  }
  modal('Special order', `
    <p class="order-text">${orders[game.orders % orders.length]}</p>
    <div class="order-meter" aria-hidden="true"><span class="needle"></span></div>
    <p class="order-text" id="instructions" role="status">Stop in the green center for a perfect shot. Earn up to <strong>${tip} coins</strong>.</p>
    <button class="gold" id="pull">Pull shot</button>`)
  const button = $('#pull')
  const needle = $('.needle')
  const started = performance.now()
  let frame, position
  function move(time) {
    position = 1 - Math.abs(((time - started) / 1300) % 2 - 1)
    needle.style.left = (position * 100) + '%'
    frame = requestAnimationFrame(move)
  }
  move(started)
  dialog.addEventListener('close', () => cancelAnimationFrame(frame), { once: true })
  button.focus()
  button.onclick = () => {
    cancelAnimationFrame(frame)
    serveOrder(1 - Math.abs(2 * position - 1))
  }
}

function resume() {
  const away = Date.now() - lastTick
  const earned = tick()
  update()
  if (earned >= 1 && away > 60000) toast(`Welcome back! Your stations earned ${exact(earned)} coins.`, 4800)
  save()
}
function suspend() {
  stopBrewing()
  tick()
  save()
}
document.addEventListener('visibilitychange', () => document.hidden ? suspend() : resume())
window.addEventListener('pagehide', suspend)
window.addEventListener('storage', event => {
  if (event.key !== SAVE || !event.newValue) return
  let incoming
  try { incoming = JSON.parse(event.newValue) } catch { return }
  if (!incoming?.game || !Number.isFinite(incoming.time)) return
  lastSave = event.newValue
  game = createGame(incoming.game)
  lastTick = incoming.time
  goal = goalIndex(game)
  if (JSON.stringify(settings) !== JSON.stringify(incoming.settings)) {
    Object.assign(settings, incoming.settings)
    applySettings()
  }
  if (dialog.open && (($('#pull') && game.orderReadyAt > Date.now()) || game.earned === 0)) dialog.close()
  tick()
  refreshShop()
})
document.addEventListener('pointerdown', unlockAudio)
document.addEventListener('keydown', unlockAudio)

applySettings()
nextQuote()
showShop(false)
resume()
setInterval(() => {
  if (document.hidden) return
  tick()
  update()
}, 125)
setInterval(() => { if (document.hasFocus() && income(game)) save() }, 30000)
setInterval(nextQuote, 30000)
