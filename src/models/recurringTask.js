const mongoose = require('mongoose')

const COLLECTION = 'recurringtasks'

const recurringTaskSchema = mongoose.Schema({
  name: { type: String, required: true },
  description: { type: String },

  // Ticket template fields
  ticketSubject: { type: String, required: true },
  ticketIssue: { type: String, required: true },
  ticketType: { type: mongoose.Schema.Types.ObjectId, ref: 'tickettypes', required: true },
  ticketGroup: { type: mongoose.Schema.Types.ObjectId, ref: 'groups', required: true },
  ticketPriority: { type: mongoose.Schema.Types.ObjectId, ref: 'priorities', required: true },
  ticketAssignee: { type: mongoose.Schema.Types.ObjectId, ref: 'accounts' },
  ticketTags: [{ type: mongoose.Schema.Types.ObjectId, ref: 'tags' }],
  checklist: [
    {
      title: { type: String, required: true }
    }
  ],

  // Scheduling
  scheduleType: { type: String, enum: ['monthly', 'quarterly', 'annual'], required: true },
  dayOfMonth: { type: Number, default: 1 },
  monthsOfYear: [{ type: Number }],
  daysBeforeDeadline: { type: Number, default: 30 },

  // State
  enabled: { type: Boolean, default: true },
  lastRun: { type: Date },
  nextRun: { type: Date },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'accounts', required: true },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date }
})

recurringTaskSchema.pre('save', function () {
  this.updatedAt = new Date()

  if (!this.nextRun) {
    this.nextRun = calculateNextRun(this)
  }
})

recurringTaskSchema.statics.getAll = async function () {
  return this.model(COLLECTION)
    .find({})
    .populate('ticketType ticketGroup ticketPriority ticketAssignee ticketTags createdBy')
    .sort({ name: 1 })
    .exec()
}

recurringTaskSchema.statics.getById = async function (id) {
  return this.model(COLLECTION)
    .findOne({ _id: id })
    .populate('ticketType ticketGroup ticketPriority ticketAssignee ticketTags createdBy')
    .exec()
}

recurringTaskSchema.statics.getEnabled = async function () {
  return this.model(COLLECTION)
    .find({ enabled: true })
    .exec()
}

// `now` is injectable for tests; production callers omit it.
function calculateNextRun (task, now = new Date()) {
  const year = now.getFullYear()
  const day = task.dayOfMonth || 1

  let months = []

  if (task.scheduleType === 'monthly') {
    // Every month
    for (let m = 0; m < 12; m++) {
      months.push(m)
    }
  } else if (task.scheduleType === 'quarterly') {
    months = [0, 3, 6, 9] // Jan, Apr, Jul, Oct
  } else if (task.scheduleType === 'annual') {
    months = task.monthsOfYear && task.monthsOfYear.length > 0 ? task.monthsOfYear : [0]
  }

  // Find the next trigger date (deadline minus lead time) that lies in the
  // future. Check this year and the next one: a January deadline with a
  // lead time reaching back into December belongs to next year's cycle.
  const sorted = [...months].sort((a, b) => a - b)
  const lead = task.daysBeforeDeadline || 30
  for (const y of [year, year + 1, year + 2]) {
    for (const m of sorted) {
      const triggerDate = new Date(y, m, day)
      triggerDate.setDate(triggerDate.getDate() - lead)
      if (triggerDate > now) return triggerDate
    }
  }

  // Unreachable for valid input (lead time below one year); keep a sane value.
  const fallback = new Date(year + 1, sorted[0] || 0, day)
  fallback.setDate(fallback.getDate() - lead)
  return fallback
}

recurringTaskSchema.statics.calculateNextRun = calculateNextRun

module.exports = mongoose.model(COLLECTION, recurringTaskSchema)
