import assert from "node:assert/strict"
import test from "node:test"
import {
  GOALS, JOB_UNLOCK, JOBS, MAX_IDLE_SECONDS, STATIONS, UPGRADES,
  advance, brew, brewValue, buyStation, buyUpgrade, changeJob, completeOrder, createGame,
  goalIndex, income, orderReward, orderTier, stationCost, stationRate,
} from "../src/game.js"

test("the first ten brews fund automation and spending preserves shift progress", () => {
  const state = createGame()
  assert.equal(income(state), 0)
  for (let i = 0; i < 9; i++) assert.equal(brew(state), 1)
  assert.equal(buyStation(state, 0), false)
  assert.equal(goalIndex(state), 0)
  brew(state)
  assert.equal(buyStation(state, 0), true)
  assert.equal(state.brews, 10)
  assert.equal(state.coins, 0)
  assert.equal(goalIndex(state), 1)
  assert.equal(advance(state, 5), 5)
  assert.equal(state.earned, 15)
  assert.equal(stationCost(state, 0), 15)
})

test("fractional idle ticks work at the exact purchase boundary", () => {
  const state = createGame({ levels: [1] })
  for (let i = 0; i < 150; i++) advance(state, 0.1)
  assert.equal(buyStation(state, 0), true)
  assert.equal(state.coins, 0)
  assert.equal(income(state), 2)
})

test("clock rollback gives no payout and a long absence pays at most eight hours", () => {
  const state = createGame({ levels: [0, 1] })
  for (const elapsed of [-1, NaN, Infinity, undefined]) {
    assert.equal(advance(state, elapsed), 0)
  }
  assert.equal(advance(state, 86400), MAX_IDLE_SECONDS * 6)
  assert.equal(state.coins, 8 * 3600 * 6)
})

test("timed orders pay out the previewed amount at both accuracy thresholds", () => {
  for (const [accuracy, tier] of [[0, 0], [0.499, 0], [0.5, 1], [0.799, 1], [0.8, 2], [1, 2]]) {
    const state = createGame({ levels: [1, 1], upgrades: [true] })
    // A brew earns 3 and the café makes 7 per second.
    const expected = [27, 71, 135][tier]
    assert.equal(orderTier(accuracy), tier)
    assert.equal(orderReward(state, tier), expected)
    assert.equal(completeOrder(state, accuracy, 0), expected)
    assert.equal(state.coins, expected)
    assert.equal(state.earned, expected)
    assert.equal(state.brews, 0)
    assert.equal(state.orders, 1)
  }
})

test("the first order is ready immediately and its 45-second cooldown survives a reload", () => {
  const state = createGame()
  assert.equal(completeOrder(state, 1, 100), 10)
  assert.equal(state.orderReadyAt, 45_100)
  const restored = createGame(JSON.parse(JSON.stringify(state)))
  for (const now of [0, 100, 45_099, NaN]) assert.equal(completeOrder(restored, 1, now), 0)
  assert.deepEqual(restored, state)
  assert.equal(completeOrder(restored, 0.5, 45_100), 5)
  assert.equal(restored.orders, 2)
  assert.equal(restored.coins, 15)
})

test("jobs unlock on total earnings and the one-minute switch timer survives reload", () => {
  const state = createGame({ earned: JOB_UNLOCK - 1 })
  assert.equal(state.job, null)
  assert.equal(state.jobReadyAt, 0)
  assert.equal(changeJob(state, 0, 100), false)
  brew(state)
  assert.equal(state.earned, 150)
  assert.equal(changeJob(state, 0, 100), true)
  assert.equal(state.jobReadyAt, 60_100)
  const restored = createGame(JSON.parse(JSON.stringify(state)))
  assert.equal(changeJob(restored, 1, 60_099), false)
  assert.equal(changeJob(restored, 0, 60_100), false)
  assert.deepEqual(restored, state)
  assert.equal(changeJob(restored, 1, 60_100), true)
  assert.equal(restored.jobReadyAt, 120_100)
})

test("job changes replace the active bonus and stack with upgrades", () => {
  const state = createGame({ earned: 200, levels: [1, 1], upgrades: [true] })
  changeJob(state, 0, 0)
  assert.equal(brew(state), 6)
  assert.equal(income(state), 7)
  changeJob(state, 1, 60_000)
  assert.equal(brew(state), 3)
  assert.equal(stationRate(state, 0), 1.25)
  assert.equal(stationRate(state, 0, 5), 12.5)
  assert.equal(advance(state, 1), 8.75)
  changeJob(state, 2, 120_000)
  assert.equal(income(state), 7)
  assert.equal(orderReward(state, 2), 3 * 135)
  assert.equal(completeOrder(state, 1, 120_000), 3 * 135)
})

test("invalid jobs and timestamps cannot start a cooldown", () => {
  const state = createGame({ earned: JOB_UNLOCK })
  for (const job of [-1, JOBS.length, 0.5, "0", null]) {
    assert.equal(changeJob(state, job, 0), false)
    assert.deepEqual(createGame({ ...state, job, jobReadyAt: 1000 }), state)
  }
  assert.equal(changeJob(state, 2, NaN), false)
  assert.deepEqual(createGame({ job: 0, jobReadyAt: 1000 }), createGame())
  assert.equal(state.jobReadyAt, 0)
})

test("station previews include the level five and ten bonuses", () => {
  const state = createGame({ levels: [4], coins: 100_000 })
  for (let level = 5; level <= 10; level++) {
    const preview = stationRate(state, 0, level)
    assert.equal(buyStation(state, 0), true)
    assert.equal(income(state), preview)
    assert.equal(preview, level * (level === 10 ? 3 : 2))
  }
})

test("upgrades stack on affected stations, scale brews and can only be bought once", () => {
  const state = createGame({ levels: [1, 1, 1, 1, 1], coins: 1_000_000 })
  for (const [i, upgrade] of UPGRADES.entries()) {
    const before = state.coins
    assert.equal(buyUpgrade(state, i), true)
    assert.equal(buyUpgrade(state, i), false)
    assert.equal(state.coins, before - upgrade.cost)
  }
  assert.deepEqual(STATIONS.map((_, i) => stationRate(state, i)), [4, 48, 200, 2000, 10000])
  assert.equal(brewValue(state), 3 + Math.floor(income(state) / 10))
  assert.equal(brew(state), 1228)
})

test("invalid purchases leave the café unchanged", () => {
  const state = createGame()
  for (const i of [0, 100, -1, undefined]) {
    assert.equal(buyStation(state, i), false)
    assert.equal(buyUpgrade(state, i), false)
  }
  assert.deepEqual(state, createGame())
})

test("saves survive a JSON round trip and invalid fields recover independently", () => {
  const state = createGame({ coins: 500, levels: [1, 1] })
  buyUpgrade(state, 0)
  advance(state, 0.25)
  brew(state)
  assert.deepEqual(createGame(JSON.parse(JSON.stringify(state))), state)
  assert.deepEqual(createGame(null), createGame())
  const recovered = createGame({
    coins: 10, earned: -1, brews: Infinity,
    levels: [-1, 2, 0.5, 9000], upgrades: [true, "true"],
  })
  assert.deepEqual(recovered, createGame({ coins: 10, earned: 10, levels: [0, 2], upgrades: [true] }))
})

test("a casual run can finish the shift and keep earning", () => {
  const state = createGame()
  // One brew per second, every five seconds buy the cheapest items in reach.
  for (let t = 1; t <= 1200 && goalIndex(state) < GOALS.length; t++) {
    advance(state, 1)
    brew(state)
    if (t % 5 !== 0) continue
    while (true) {
      const options = [
        ...STATIONS.map((_, i) => ({ price: stationCost(state, i), buy: buyStation, i })),
        ...UPGRADES.map(({ cost }, i) => ({ price: cost, buy: buyUpgrade, i }))
          .filter(({ i }) => !state.upgrades[i]),
      ]
      const { price, buy, i } = options.sort((a, b) => a.price - b.price)[0]
      if (price > state.coins) break
      assert.equal(buy(state, i), true)
    }
  }
  assert.equal(goalIndex(state), GOALS.length)
  assert.ok(state.levels.every(level => level > 0))
  const earned = state.earned
  advance(state, 1)
  assert.ok(state.earned > earned)
})
