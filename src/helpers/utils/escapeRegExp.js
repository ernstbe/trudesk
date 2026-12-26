// Escapes user input so it can be used inside a regular expression as plain text.
module.exports = value => String(value).replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')
