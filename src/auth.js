function parseBasicAuth(header) {
  if (!header || !header.startsWith("Basic ")) {
    return null;
  }
  const encoded = header.slice(6).trim();
  let decoded;
  try {
    decoded = Buffer.from(encoded, "base64").toString("utf8");
  } catch {
    return null;
  }
  const colon = decoded.indexOf(":");
  if (colon === -1) {
    return null;
  }
  return {
    username: decoded.slice(0, colon),
    password: decoded.slice(colon + 1),
  };
}

function requireBasicAuth(token) {
  return function basicAuth(req, res, next) {
    const creds = parseBasicAuth(req.headers.authorization);
    if (!creds || creds.password !== token) {
      res.set("WWW-Authenticate", 'Basic realm="zip-store"');
      return res.status(401).json({ error: "unauthorized" });
    }
    next();
  };
}

module.exports = { parseBasicAuth, requireBasicAuth };
