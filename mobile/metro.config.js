const path = require("node:path")
const { getDefaultConfig } = require("expo/metro-config")

const config = getDefaultConfig(__dirname)
config.maxWorkers = 2
// Pure formatting and snooze helpers are shared with the web client.
config.watchFolders.push(path.resolve(__dirname, "../frontend/src"))
module.exports = config
