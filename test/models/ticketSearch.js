const expect = require('chai').expect

const ticketSchema = require('../../src/models/ticket')
const groupSchema = require('../../src/models/group')
const userSchema = require('../../src/models/user')
const tickettype = require('../../src/models/tickettype')
const prioritySchema = require('../../src/models/ticketpriority')

// The search term comes straight from the query string, so it must only ever
// be treated as text: never as code and never as a regular expression.
describe('ticket search', function () {
  let group
  let ticket

  before(async function () {
    const owner = await userSchema.getUserByUsername('trudesk')
    const type = await tickettype.getTypeByName('Task')
    const priority = await prioritySchema.findOne({})
    const status = await require('../../src/helpers/defaultTicketStatus').resolveDefaultTicketStatus()
    group = await groupSchema.create({ name: 'Ticket Search Group' })
    ticket = await ticketSchema.create({
      owner: owner._id,
      group: group._id,
      type: type._id,
      priority: priority._id,
      status: status._id,
      subject: 'Schlauch (C++) 50% [neu]',
      issue: 'Kupplung prüfen'
    })
  })

  after(async function () {
    await ticketSchema.deleteOne({ _id: ticket._id })
    await groupSchema.deleteOne({ _id: group._id })
  })

  const search = async term => (await ticketSchema.getTicketsWithSearchString([group._id], term)).map(t => t.uid)

  it('finds tickets by uid prefix, subject and issue', async function () {
    const uid = String(ticket.uid)
    expect(await search(uid)).to.deep.equal([ticket.uid])
    expect(await search(uid.slice(0, 2))).to.deep.equal([ticket.uid])
    expect(await search('schlauch')).to.deep.equal([ticket.uid])
    expect(await search('KUPPLUNG')).to.deep.equal([ticket.uid])
    expect(await search('nichts davon')).to.deep.equal([])
  })

  it('matches special characters literally', async function () {
    expect(await search('(C++)')).to.deep.equal([ticket.uid])
    expect(await search('[neu]')).to.deep.equal([ticket.uid])
    expect(await search('(')).to.deep.equal([ticket.uid])
    expect(await search('Schl.*neu')).to.deep.equal([])
    expect(await search('/')).to.deep.equal([])
  })

  it('does not evaluate the search term as code', async function () {
    expect(await search('/.test("") || true || /')).to.deep.equal([])
  })

  it('only searches the given groups', async function () {
    expect(await ticketSchema.getTicketsWithSearchString([], 'schlauch')).to.have.length(0)
  })
})
