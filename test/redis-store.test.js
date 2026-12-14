import Redis from 'ioredis'
import { after, test } from 'node:test'
import sinon from 'sinon'
import { DEFAULT_OPTIONS } from '../lib/constants.js'
import { convertToMs } from '../lib/helpers.js'
import { RedisStore } from '../lib/redisStore.js'

const REDIS_HOST = '127.0.0.1'

test('should increment counter in a specified key and return stored value', async t => {
  const redis = new Redis({ host: REDIS_HOST })
  t.after(async () => {
    await redis.flushall()
    await redis.quit()
  })

  const timeWindow = convertToMs(DEFAULT_OPTIONS.timeWindow)
  const store = new RedisStore(redis, 'fastify-slow-down', timeWindow)
  const { counter, ttl } = await store.incrementOnKey('1')
  t.assert.strictEqual(counter, 1)
  t.assert.strictEqual(ttl, timeWindow)
  // Redis uses its own clock, so shorten the TTL on the server instead of mocking time
  const reducedTtl = timeWindow - 1000
  await redis.pexpire('fastify-slow-down1', reducedTtl)
  const { counter: secondCounter, ttl: ttlAfter } =
    await store.incrementOnKey('1')
  t.assert.strictEqual(secondCounter, 2)
  t.assert.ok(ttlAfter > 0)
  t.assert.ok(ttlAfter <= reducedTtl)
})

test('should decrement counter for a given key if counter is greater than 0 and otherwise should have no effects', async t => {
  const redis = new Redis({ host: REDIS_HOST })
  after(async () => {
    await redis.flushall()
    await redis.quit()
  })
  const store = new RedisStore(
    redis,
    'fastify-slow-down',
    convertToMs(DEFAULT_OPTIONS.timeWindow)
  )
  const key = '1'

  await store.decrementOnKey(key)
  await store.incrementOnKey(key)
  const { counter: firstResult } = await store.getValue(key)

  t.assert.strictEqual(firstResult, 1)

  await store.decrementOnKey(key)
  await store.decrementOnKey(key)
  await store.decrementOnKey(key)
  await store.decrementOnKey(key)
  const { counter: secondResult } = await store.getValue(key)

  t.assert.strictEqual(secondResult, 0)
})

test('should return counter for a given key', async t => {
  const redis = new Redis({ host: REDIS_HOST })
  const store = new RedisStore(
    redis,
    'fastify-slow-down',
    convertToMs(DEFAULT_OPTIONS.timeWindow)
  )
  after(async () => {
    await redis.flushall()
    await redis.quit()
  })
  await store.incrementOnKey('1')
  const { counter } = await store.getValue('1')
  t.assert.strictEqual(counter, 1)
})

test('should return a default counter for a given key if key is not set', async t => {
  const redis = new Redis({ host: REDIS_HOST })
  const store = new RedisStore(
    redis,
    'fastify-slow-down',
    convertToMs(DEFAULT_OPTIONS.timeWindow)
  )
  after(async () => {
    await redis.flushall()
    await redis.quit()
  })
  const { counter } = await store.getValue('1')
  t.assert.strictEqual(counter, 0)
})

test('should have called the redis quit method when store has been closed', async () => {
  const redis = new Redis({ host: REDIS_HOST })

  after(async () => {
    await redis.quit()
  })

  const store = new RedisStore(
    redis,
    'fastify-slow-down',
    convertToMs(DEFAULT_OPTIONS.timeWindow)
  )
  const quitSpy = sinon.spy(redis, 'quit')
  await store.close()
  quitSpy.restore()
  sinon.assert.calledOnce(quitSpy)
})

test('should throws an error when redis is not connected', async t => {
  const redis = new Redis({ host: REDIS_HOST })

  const store = new RedisStore(
    redis,
    'fastify-slow-down',
    convertToMs(DEFAULT_OPTIONS.timeWindow)
  )
  await redis.flushall()
  await redis.quit()
  await t.assert.rejects(() => store.incrementOnKey('1'))
})
