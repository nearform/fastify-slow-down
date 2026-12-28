import Fastify from 'fastify'
import { mock, test } from 'node:test'

import slowDownPlugin from '../index.js'
import { DEFAULT_OPTIONS, HEADERS } from '../lib/constants.js'
import { convertToMs } from '../lib/helpers.js'
import { internalFetch, slowDownAPI } from './helpers.js'

const APP_RESPONSE_TEXT = 'Hello from the fastify-slow-down plugin'

function setup() {
  const fastify = Fastify()
  fastify.register(slowDownPlugin)
  fastify.get('/', async () => APP_RESPONSE_TEXT)
  return fastify
}

function teardownSetup(t, fastify) {
  t.after(() => {
    fastify.close()
    mock.timers.reset()
  })
}

test('should reset the delay', async t => {
  const fastify = setup()
  mock.timers.enable()
  teardownSetup(t, fastify)
  await fastify.listen()
  const port = fastify.server.address().port

  await slowDownAPI(DEFAULT_OPTIONS.delayAfter, () => internalFetch(port, '/'))

  mock.timers.tick(convertToMs(DEFAULT_OPTIONS.timeWindow))

  const response = await internalFetch(port, '/')

  t.assert.strictEqual(await response.text(), APP_RESPONSE_TEXT)
  t.assert.strictEqual(
    response.headers.get([HEADERS.remaining]),
    String(DEFAULT_OPTIONS.delayAfter - 1)
  )
  t.assert.strictEqual(response.headers.get([HEADERS.delay]), null)
})

test('should reset the delay only for a specific request', async t => {
  const fastify = setup()
  mock.timers.enable()
  teardownSetup(t, fastify)

  await fastify.listen()
  const port = fastify.server.address().port

  await slowDownAPI(DEFAULT_OPTIONS.delayAfter, () => internalFetch(port, '/'))

  //We're making a request from a different IP address
  let anotherResponse = await fastify.inject({
    path: '/',
    method: 'GET'
  })

  t.assert.strictEqual(anotherResponse.body, APP_RESPONSE_TEXT)
  t.assert.strictEqual(
    anotherResponse.headers[HEADERS.remaining],
    String(DEFAULT_OPTIONS.delayAfter - 1)
  )

  /**
    We want to wait for a half of the time window
    and then make a new request from the same IP address as before
    We want to be sure that this request doesn't affect other ones
  */
  mock.timers.tick(convertToMs(DEFAULT_OPTIONS.timeWindow) / 2)

  anotherResponse = await fastify.inject({
    path: '/',
    method: 'GET'
  })

  t.assert.strictEqual(anotherResponse.body, APP_RESPONSE_TEXT)
  t.assert.strictEqual(
    anotherResponse.headers[HEADERS.remaining],
    String(DEFAULT_OPTIONS.delayAfter - 2)
  )

  /**
   * We want to wait for another half of the time window
   * and then make an additional request that shouldn't be delayed
   * and should contain proper headers
   */
  mock.timers.tick(convertToMs(DEFAULT_OPTIONS.timeWindow) / 2)

  const response = await internalFetch(port, '/')
  t.assert.strictEqual(await response.text(), APP_RESPONSE_TEXT)
  t.assert.strictEqual(
    response.headers.get([HEADERS.remaining]),
    String(DEFAULT_OPTIONS.delayAfter - 1)
  )
  t.assert.strictEqual(response.headers.get([HEADERS.delay]), null)

  /**
   * We want to wait for another half of the time window and
   * then a request from the different IP address will have proper headers
   */
  mock.timers.tick(convertToMs(DEFAULT_OPTIONS.timeWindow) / 2)

  anotherResponse = await fastify.inject({
    path: '/',
    method: 'GET'
  })
  t.assert.strictEqual(anotherResponse.body, APP_RESPONSE_TEXT)
  t.assert.strictEqual(
    anotherResponse.headers[HEADERS.remaining],
    String(DEFAULT_OPTIONS.delayAfter - 1)
  )
})
