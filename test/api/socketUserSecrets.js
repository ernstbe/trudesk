const expect = require('chai').expect
const ioClient = require('socket.io-client')

const userSchema = require('../../src/models/user')
const roleSchema = require('../../src/models/role')

// Online-status events carry the connected users to every other client. The
// token lookup selects password and access tokens, so those must never stay on
// the user object a socket keeps.
describe('socket events - no user secrets', function () {
  this.timeout(10000)

  const secrets = ['victim-legacy-secret-token', 'victim-device-secret-token', '$2a$04$350Dkwcq9EpJLFhbeLB0buFcyFkI9q3edQEPpy']
  const sockets = []
  const users = []

  before(async function () {
    const roles = await roleSchema.getRoles()
    const make = (username, normalized, extra) => userSchema.create({
      username,
      password: secrets[2] + '/zqLjROMD9LPToW',
      fullname: username,
      email: username + '@trudesk.io',
      role: roles.find(r => r.normalized === normalized)._id,
      ...extra
    })
    users.push(await make('socketsecret.victim', 'admin', {
      accessToken: secrets[0],
      accessTokens: [{ token: secrets[1], lastUsedAt: new Date() }]
    }))
    users.push(await make('socketsecret.listener', 'user', { accessToken: 'socketsecret-listener-token' }))
  })

  after(async function () {
    sockets.forEach(s => s.disconnect())
    await new Promise(resolve => setTimeout(resolve, 200))
    await userSchema.deleteMany({ _id: { $in: users.map(u => u._id) } })
  })

  function connect (token, onEvent) {
    return new Promise((resolve, reject) => {
      const socket = ioClient('http://localhost:3111', { query: { token }, transports: ['websocket'], forceNew: true })
      sockets.push(socket)
      if (onEvent) socket.onAny(onEvent)
      socket.on('connect', () => resolve(socket))
      socket.on('connect_error', reject)
    })
  }

  it('does not send password hashes or access tokens to other clients', async function () {
    const received = []
    const listener = await connect('socketsecret-listener-token', (event, ...args) => received.push(JSON.stringify([event, args])))
    await connect(secrets[1])
    listener.emit('updateUsers')
    listener.emit('$trudesk:global:ui:online_status:update')
    await new Promise(resolve => setTimeout(resolve, 800))

    const victimId = users[0]._id.toString()
    expect(received.some(r => r.includes(victimId)), 'listener sees the victim online').to.equal(true)
    const leaks = received.filter(r => secrets.some(s => r.includes(s) || /"(password|accessTokens?)":/.test(r))).map(r => r.slice(0, 60))
    expect(leaks).to.deep.equal([])
  })
})
