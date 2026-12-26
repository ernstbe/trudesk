/*
 *       .                             .o8                     oooo
 *    .o8                             "888                     `888
 *  .o888oo oooo d8b oooo  oooo   .oooo888   .ooooo.   .oooo.o  888  oooo
 *    888   `888""8P `888  `888  d88' `888  d88' `88b d88(  "8  888 .8P'
 *    888    888      888   888  888   888  888ooo888 `"Y88b.   888888.
 *    888 .  888      888   888  888   888  888    .o o.  )88b  888 `88b.
 *    "888" d888b     `V88V"V8P' `Y8bod88P" `Y8bod8P' 8""888P' o888o o888o
 *  ========================================================================
 *  Author:     Chris Brame
 *  Updated:    1/20/19 4:43 PM
 *  Copyright (c) 2014-2019. All rights reserved.
 */
const winston = require('../logger')
const utils = require('../helpers/utils')
const userSchema = require('../models/user')

// Tracks who is online and through which sockets. Targeted socket events
// (utils.sendToUser) and the online bubbles in the web UI depend on this.
const sharedVars = require('./index').shared
const socketEventConst = require('./socketEventConsts')

const events = {}

function register (socket) {
  events.onSetUserOnlineStatus(socket)
  events.updateOnlineBubbles(socket)
  events.onDisconnect(socket)

  if (socket.request.user.logged_in) {
    joinPresence(socket)
  }
}

function eventLoop () {
  updateOnlineBubbles()
}

events.onSetUserOnlineStatus = function (socket) {
  socket.on(socketEventConst.UI_ONLINE_STATUS_SET, data => {
    const state = data.state
    const user = socket.request.user
    let exists = false

    if (state === 'idle') {
      if (Object.prototype.hasOwnProperty.call(sharedVars.idleUsers, user.username.toLowerCase())) exists = true

      if (!exists) {
        if (user.username.length !== 0) {
          sharedVars.idleUsers[user.username.toLowerCase()] = {
            sockets: [socket.id],
            user
          }

          updateOnlineBubbles()
        }
      } else {
        const idleUser = sharedVars.idleUsers[user.username.toLowerCase()]
        if (idleUser !== undefined) {
          idleUser.sockets.push(socket.id)

          updateOnlineBubbles()
        }
      }
    } else if (state === 'active') {
      if (Object.prototype.hasOwnProperty.call(sharedVars.idleUsers, user.username.toLowerCase())) {
        delete sharedVars.idleUsers[user.username.toLowerCase()]

        updateOnlineBubbles()
      }
    }
  })
}

function updateOnlineBubbles () {
  // Send arrays, not objects: the React Avatar component calls `.some(...)`.
  // This goes to every connected client, so only expose the user id.
  const toPublic = entry => ({ user: { _id: entry[1].user._id } })
  const sortedUserList = Object.entries(sharedVars.usersOnline)
    .sort(function (a, b) { return a[0].localeCompare(b[0]) })
    .map(toPublic)
  const sortedIdleList = Object.entries(sharedVars.idleUsers)
    .sort(function (a, b) { return a[0].localeCompare(b[0]) })
    .map(toPublic)

  utils.sendToAllConnectedClients(io, socketEventConst.UI_ONLINE_STATUS_UPDATE, {
    sortedUserList,
    sortedIdleList
  })
}

events.updateOnlineBubbles = function (socket) {
  socket.on(socketEventConst.UI_ONLINE_STATUS_UPDATE, function () {
    updateOnlineBubbles()
  })
}

function joinPresence (socket) {
  const user = socket.request.user
  let exists = false
  if (Object.prototype.hasOwnProperty.call(sharedVars.usersOnline, user.username.toLowerCase())) {
    exists = true
  }

  if (!exists) {
    if (user.username.length !== 0) {
      sharedVars.usersOnline[user.username] = {
        sockets: [socket.id],
        user
      }

      utils.sendToSelf(socket, 'joinSuccessfully')
      sharedVars.sockets.push(socket)
    }
  } else {
    sharedVars.usersOnline[user.username].sockets.push(socket.id)
    utils.sendToSelf(socket, 'joinSuccessfully')
    sharedVars.sockets.push(socket)
  }

  updateOnlineBubbles()
}

events.onDisconnect = function (socket) {
  socket.on('disconnect', function (reason) {
    const user = socket.request.user

    if (sharedVars.usersOnline[user.username] !== undefined) {
      const userSockets = sharedVars.usersOnline[user.username].sockets

      if (userSockets.length < 2) {
        delete sharedVars.usersOnline[user.username]
      } else {
        sharedVars.usersOnline[user.username].sockets = userSockets.filter(s => s !== socket.id)
      }

      const o = sharedVars.sockets.findIndex(s => s && s.id === socket.id)
      if (o !== -1) sharedVars.sockets.splice(o, 1)
    }

    if (sharedVars.idleUsers[user.username] !== undefined) {
      const idleSockets = sharedVars.idleUsers[user.username].sockets

      if (idleSockets.length < 2) {
        delete sharedVars.idleUsers[user.username]
      } else {
        sharedVars.idleUsers[user.username].sockets = idleSockets.filter(s => s !== socket.id)
      }

      const i = sharedVars.sockets.findIndex(s => s && s.id === socket.id)
      if (i !== -1) sharedVars.sockets.splice(i, 1)
    }

    // Save lastOnline Time. getUser is an async static; drive it via the
    // promise instead of the dropped node callback.
    userSchema
      .getUser(user._id)
      .then(function (u) {
        if (u) {
          u.lastOnline = new Date()
          return u.save()
        }
      })
      .catch(function (err) {
        winston.warn(err)
      })

    // updateOnlineBubbles()

    if (reason === 'transport error') {
      reason = 'client terminated'
    }

    winston.debug('User disconnected (' + reason + '): ' + user.username + ' - ' + socket.id)
  })
}

module.exports = {
  events,
  eventLoop,
  register
}
