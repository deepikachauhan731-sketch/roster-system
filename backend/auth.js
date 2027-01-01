// Login ka saara kaam: token, password, role check, aur galat login ki limit.
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const pool = require("./db");

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) {
    throw new Error("JWT_SECRET is missing or too short. Add a line JWT_SECRET=<32 or more random characters> to backend/.env");
  }
  return s;
}

// Server start hote hi check: secret na ho to chalne hi mat do
function assertConfigured() {
  secret();
}

const TOKEN_HOURS = Number(process.env.TOKEN_HOURS) || 8;

function signToken(user) {
  return jwt.sign({ sub: user.id }, secret(), { algorithm: "HS256", expiresIn: `${TOKEN_HOURS}h` });
}

const hashPassword = (plain) => bcrypt.hash(plain, 10);
const checkPassword = (plain, hash) => bcrypt.compare(plain, hash);

// Is hash se user na milne par bhi utna hi time lagta hai (taaki pata na chale email sahi tha)
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

// Har request par: token sahi hai? user abhi bhi database mein hai?
async function requireAuth(req, res, next) {
  try {
    const [scheme, token] = (req.headers.authorization || "").split(" ");
    if (scheme !== "Bearer" || !token) return res.status(401).json({ error: "Please log in" });

    let payload;
    try {
      payload = jwt.verify(token, secret(), { algorithms: ["HS256"] });
    } catch {
      return res.status(401).json({ error: "Your session has expired. Please log in again." });
    }

    const [rows] = await pool.query(
      `SELECT u.id, u.email, u.role, u.employee_id, u.brand_id,
              COALESCE(e.name, b.name) AS name, e.pod_id, b.name AS brand
       FROM users u
       LEFT JOIN employees e ON e.id = u.employee_id
       LEFT JOIN brands b ON b.id = u.brand_id
       WHERE u.id = ?`,
      [payload.sub]
    );
    if (rows.length === 0) return res.status(401).json({ error: "This account no longer exists" });
    req.user = rows[0];
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not check your login" });
  }
}

const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ error: "You are not allowed to do this" });

// Sirf GET sab logged-in ko, baaki sirf manager ko
const managerForWrites = (req, res, next) =>
  req.method === "GET" ? next() : requireRole("manager")(req, res, next);

// ---- Galat login ki limit (memory mein, ek server ke liye kaafi) ----
function makeLimiter(max = Number(process.env.LOGIN_MAX_ATTEMPTS) || 5, windowMs = 15 * 60 * 1000) {
  const hits = new Map(); // key -> { count, first }
  return {
    check(key) {
      const h = hits.get(key);
      if (!h) return 0;
      if (Date.now() - h.first > windowMs) {
        hits.delete(key);
        return 0;
      }
      return h.count >= max ? Math.ceil((windowMs - (Date.now() - h.first)) / 60000) : 0;
    },
    fail(key) {
      const h = hits.get(key);
      if (!h || Date.now() - h.first > windowMs) hits.set(key, { count: 1, first: Date.now() });
      else h.count++;
    },
    reset(key) {
      hits.delete(key);
    },
  };
}

module.exports = {
  assertConfigured, signToken, hashPassword, checkPassword, DUMMY_HASH,
  requireAuth, requireRole, managerForWrites, makeLimiter,
};
