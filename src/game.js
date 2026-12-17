// All prices and per-second rates are in coins. Save arrays use catalog order.
export const STATIONS = [
  {
    name: "Pour-over", baseCost: 10, baseRate: 1,
    description: "Three pours, two timers, one very patient regular.",
  },
  {
    name: "Espresso", baseCost: 125, baseRate: 6,
    description: "18 grams in. 36 grams out. No small talk.",
  },
  {
    name: "Milk Bar", baseCost: 1_500, baseRate: 50,
    description: "Swans on request. Ferns by accident.",
  },
  {
    name: "Roaster", baseCost: 20_000, baseRate: 500,
    description: "First crack and the neighbors are awake.",
  },
  {
    name: "Quantum Brewer", baseCost: 250_000, baseRate: 5_000,
    description: "Both over- and under-extracted until tasted.",
  },
]

export const UPGRADES = [
  {
    name: "Burr Grinder", cost: 40, description: "+2 coins per brew",
    flavor: "Grind finer. Yes, finer than that.",
  },
  {
    name: "Custom Water", cost: 600, description: "2× Pour-over & Espresso",
    flavor: "We removed all the minerals to add our own.",
    doubles: [0, 1],
  },
  {
    name: "Tasting Notes", cost: 5_000, description: "Add 10% of income/s per brew",
    flavor: "Hints of nectarine and student debt.",
  },
  {
    name: "Flight Menu", cost: 40_000, description: "2× Espresso, Milk Bar & Roaster",
    flavor: "Three tiny cups. One very long explanation.",
    doubles: [1, 2, 3],
  },
  {
    name: "Micro Lot", cost: 600_000, description: "2× all station income",
    flavor: "We know both beans by name.",
    doubles: [0, 1, 2, 3, 4],
  },
]

export const JOB_UNLOCK = 150
export const JOB_COOLDOWN_MS = 60_000
export const JOBS = [
  { name: "Hand Brewer", description: "2× coins per hand brew" },
  { name: "Shift Lead", description: "25% more station income" },
  { name: "Q Grader", description: "3× tips from special orders" },
]

export const GOALS = [
  { name: "First sale", target: 10 },
  { name: "Dialed in", target: JOB_UNLOCK },
  { name: "Morning rush", target: 2_000 },
  { name: "Local favorite", target: 30_000 },
  { name: "Cupping club", target: 300_000 },
  { name: "Roast royalty", target: 2_000_000 },
  { name: "Third wave icon", target: 15_000_000 },
]

export const MAX_IDLE_SECONDS = 8 * 60 * 60
export const ORDER_COOLDOWN_MS = 45_000
const ORDER_REWARDS = [
  { brews: 2, seconds: 3 },
  { brews: 5, seconds: 8 },
  { brews: 10, seconds: 15 },
]

function nonnegative(value) {
  return Number.isFinite(value) && value > 0 ? value : 0
}

function validJob(index) {
  return Number.isInteger(index) && index >= 0 && index < JOBS.length
}

export function createGame(saved) {
  const coins = nonnegative(saved?.coins)
  const earned = Math.max(coins, nonnegative(saved?.earned))
  const job = earned >= JOB_UNLOCK && validJob(saved?.job) ? saved.job : null
  return {
    coins,
    earned,
    job,
    jobReadyAt: job === null ? 0 : nonnegative(saved?.jobReadyAt),
    brews: Math.floor(nonnegative(saved?.brews)),
    orders: Math.floor(nonnegative(saved?.orders)),
    orderReadyAt: nonnegative(saved?.orderReadyAt),
    levels: STATIONS.map((_, i) => {
      const level = saved?.levels?.[i]
      // Reject corrupt levels before exponentiating them for the next price.
      return Number.isInteger(level) && level >= 0 && level <= 1000 ? level : 0
    }),
    upgrades: UPGRADES.map((_, i) => saved?.upgrades?.[i] === true),
  }
}

export function changeJob(state, index, nowMs) {
  if (state.earned < JOB_UNLOCK || !validJob(index) || index === state.job) return false
  if (!Number.isFinite(nowMs) || nowMs < state.jobReadyAt) return false
  state.job = index
  state.jobReadyAt = nowMs + JOB_COOLDOWN_MS
  return true
}

export function stationCost(state, index) {
  return Math.ceil(STATIONS[index].baseCost * 1.5 ** state.levels[index])
}

// Pass a prospective level to preview a purchase, including milestone bonuses.
export function stationRate(state, index, level = state.levels[index]) {
  const multiplier = level >= 10 ? 3 : level >= 5 ? 2 : 1
  let rate = STATIONS[index].baseRate * level * multiplier
  UPGRADES.forEach((upgrade, i) => {
    if (state.upgrades[i] && upgrade.doubles?.includes(index)) rate *= 2
  })
  return state.job === 1 ? rate * 1.25 : rate
}

export function income(state) {
  return STATIONS.reduce((total, _, i) => total + stationRate(state, i), 0)
}

export function brewValue(state) {
  const [grinder, , notes] = state.upgrades
  const value = 1 + (grinder ? 2 : 0) + (notes ? Math.floor(income(state) / 10) : 0)
  return state.job === 0 ? value * 2 : value
}

export function goalIndex(state) {
  const next = GOALS.findIndex(goal => state.earned < goal.target)
  return next === -1 ? GOALS.length : next
}

// Don't leave an exactly affordable purchase just out of reach after fractional ticks.
function credit(balance, amount) {
  const total = balance + amount
  const nearest = Math.round(total)
  return Math.abs(total - nearest) < 1e-9 ? nearest : total
}

function earn(state, amount) {
  state.coins = credit(state.coins, amount)
  state.earned = credit(state.earned, amount)
  return amount
}

export function brew(state) {
  state.brews++
  return earn(state, brewValue(state))
}

export function advance(state, seconds) {
  const elapsed = Math.min(nonnegative(seconds), MAX_IDLE_SECONDS)
  return earn(state, income(state) * elapsed)
}

export function orderTier(accuracy) {
  return accuracy >= 0.8 ? 2 : accuracy >= 0.5 ? 1 : 0
}

export function orderReward(state, tier) {
  const { brews, seconds } = ORDER_REWARDS[tier]
  const tip = brews * brewValue(state) + seconds * income(state)
  return state.job === 2 ? tip * 3 : tip
}

export function completeOrder(state, accuracy, now) {
  if (!Number.isFinite(now) || now < state.orderReadyAt || !Number.isFinite(accuracy)) return 0
  state.orderReadyAt = now + ORDER_COOLDOWN_MS
  state.orders++
  return earn(state, orderReward(state, orderTier(accuracy)))
}

export function buyStation(state, index) {
  if (!Number.isInteger(index) || !STATIONS[index]) return false
  const price = stationCost(state, index)
  if (state.coins < price) return false
  state.coins -= price
  state.levels[index]++
  return true
}

export function buyUpgrade(state, index) {
  if (!Number.isInteger(index) || !UPGRADES[index] || state.upgrades[index]) return false
  const { cost } = UPGRADES[index]
  if (state.coins < cost) return false
  state.coins -= cost
  state.upgrades[index] = true
  return true
}
