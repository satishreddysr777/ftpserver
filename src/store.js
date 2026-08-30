const fs = require("node:fs");
const path = require("node:path");

function safeZipName(original) {
  const base = path.basename(String(original || "").replace(/\\/g, "/"));
  if (!base.toLowerCase().endsWith(".zip")) return null;
  if (base.length <= 4 || base.includes("\0") || base.includes("..")) {
    return null;
  }
  if (!/^[\w.+\- ]+\.zip$/i.test(base)) return null;
  return base;
}

function createStore(dataDir) {
  dataDir = path.resolve(dataDir);
  fs.mkdirSync(dataDir, { recursive: true });
  const metaPath = () => path.join(dataDir, "name.txt");

  function currentName() {
    if (fs.existsSync(metaPath())) {
      const name = fs.readFileSync(metaPath(), "utf8").trim();
      if (name && fs.existsSync(path.join(dataDir, name))) {
        return name;
      }
    }
    if (fs.existsSync(path.join(dataDir, "latest.zip"))) {
      return "latest.zip";
    }
    return null;
  }

  function filePath() {
    const name = currentName();
    return name ? path.join(dataDir, name) : null;
  }

  return {
    filePath,
    currentName,
    hasFile() {
      return Boolean(currentName());
    },
    saveZip(buffer, originalName) {
      const name = safeZipName(originalName);
      if (!name) {
        throw new Error("invalid zip name");
      }
      const previous = currentName();
      const dest = path.join(dataDir, name);
      const temp = path.join(dataDir, name + ".tmp");
      fs.writeFileSync(temp, buffer);
      fs.renameSync(temp, dest);
      fs.writeFileSync(metaPath(), name);
      if (previous && previous !== name) {
        const old = path.join(dataDir, previous);
        if (fs.existsSync(old)) {
          fs.unlinkSync(old);
        }
      }
      return name;
    },
  };
}

module.exports = { createStore, safeZipName };
