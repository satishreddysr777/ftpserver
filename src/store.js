const fs = require("node:fs");
const path = require("node:path");

function createStore(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const filePath = () => path.join(dataDir, "latest.zip");
  const tempPath = () => path.join(dataDir, "latest.zip.tmp");

  return {
    filePath,
    hasFile() {
      return fs.existsSync(filePath());
    },
    saveZip(buffer) {
      fs.writeFileSync(tempPath(), buffer);
      fs.renameSync(tempPath(), filePath());
    },
    createReadStream() {
      return fs.createReadStream(filePath());
    },
  };
}

module.exports = { createStore };
