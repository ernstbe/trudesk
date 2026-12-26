const expect = require('chai').expect
const superagent = require('superagent')

const userSchema = require('../../src/models/user')

// Clients sign the user out on 401, so only a token the server really does not
// know may answer 401 - not a failed database lookup.
describe('access token lookup failure', function () {
  const get = (path, token) => superagent.get('http://localhost:3111' + path).set('accesstoken', token).ok(() => true)
  const original = userSchema.getUserByAccessToken

  afterEach(function () { userSchema.getUserByAccessToken = original })

  for (const path of ['/api/v2/login', '/api/v1/tickets/types']) {
    it('answers 503 when the lookup fails and 401 for an unknown token: ' + path, async function () {
      expect((await get(path, 'unknown-token')).status).to.equal(401)
      userSchema.getUserByAccessToken = async () => { throw new Error('database down') }
      expect((await get(path, 'unknown-token')).status).to.equal(503)
    })
  }
})
