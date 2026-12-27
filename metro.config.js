const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// Git worktrees in this folder hold a second copy of the app.
const worktrees = path.join(__dirname, ".worktrees") + path.sep;
config.resolver.blockList = [
  config.resolver.blockList,
  new RegExp(`^${worktrees.replace(/[\\.*+?^${}()|[\]]/g, "\\$&")}`),
].flat();

module.exports = config;
