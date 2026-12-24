const expect = require('chai').expect
const superagent = require('superagent')

const userSchema = require('../../src/models/user')
const roleSchema = require('../../src/models/role')
const groupSchema = require('../../src/models/group')
const ticketModel = require('../../src/models/ticket')
const tickettype = require('../../src/models/tickettype')
const prioritySchema = require('../../src/models/ticketpriority')
const statusSchema = require('../../src/models/ticketStatus')

// The PWA moves from v1 to v2. For customers (role "User") v2 differed from
// v1: the list hid group tickets of other owners, and internal notes were
// returned to callers without the tickets:notes grant.
describe('v2 tickets — parity with v1 for customers', function () {
  const baseUrl = 'http://localhost:3111'
  const token = 'v2-parity-customer-token'
  let customer, owner, ownGroup, foreignGroup, ticket, foreignTicket

  function get (path, accessToken) {
    return superagent.get(baseUrl + path).set('accesstoken', accessToken || token).ok(() => true)
  }

  before(async function () {
    const roles = await roleSchema.getRoles()
    customer = await userSchema.create({
      username: 'v2parity.customer',
      password: 'irrelevant',
      fullname: 'V2 Parity Customer',
      email: 'v2parity.customer@trudesk.io',
      role: roles.find(r => r.normalized === 'user')._id,
      accessToken: token
    })
    owner = await userSchema.getUserByUsername('trudesk')
    ownGroup = await groupSchema.create({ name: 'V2 Parity Own', members: [customer._id, owner._id] })
    foreignGroup = await groupSchema.create({ name: 'V2 Parity Foreign' })

    const type = await tickettype.getTypeByName('Task')
    const priority = await prioritySchema.findOne({})
    const status = await statusSchema.findOne({ uid: 1 })
    const make = group => ticketModel.create({
      owner: owner._id,
      group: group._id,
      type: type._id,
      status: status._id,
      priority: priority._id,
      subject: 'v2 parity fixture',
      issue: 'fixture',
      notes: [{ owner: owner._id, date: new Date(), note: 'internal' }]
    })
    ticket = await make(ownGroup)
    foreignTicket = await make(foreignGroup)
  })

  after(async function () {
    await ticketModel.deleteMany({ _id: { $in: [ticket._id, foreignTicket._id] } })
    await groupSchema.deleteMany({ _id: { $in: [ownGroup._id, foreignGroup._id] } })
    await userSchema.deleteOne({ _id: customer._id })
  })

  it('lists only own tickets by default (web UI behaviour)', async function () {
    const res = await get('/api/v2/tickets?limit=1000')
    expect(res.status).to.equal(200)
    expect(res.body.tickets).to.have.length(0)
  })

  it('scope=groups lists the visible groups, without internal notes', async function () {
    const res = await get('/api/v2/tickets?scope=groups&limit=1000')
    expect(res.status).to.equal(200)
    expect(res.body.tickets.map(t => t.uid)).to.deep.equal([ticket.uid])
    expect(res.body.totalCount).to.equal(1)
    expect(res.body.tickets[0].notes).to.have.length(0)
  })

  it('single ticket hides internal notes', async function () {
    const res = await get('/api/v2/tickets/' + ticket.uid)
    expect(res.status).to.equal(200)
    expect(res.body.ticket.notes).to.have.length(0)
    const stored = await ticketModel.findById(ticket._id)
    expect(stored.notes).to.have.length(1)
  })

  it('scope=groups does not open foreign groups', async function () {
    const res = await get('/api/v2/tickets/' + foreignTicket.uid)
    expect(res.status).to.equal(403)
  })
})
