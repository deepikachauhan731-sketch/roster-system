const express = require("express");
const pool = require("../db");
const { handleError } = require("../helpers");
const { signToken, hashPassword, checkPassword, DUMMY_HASH, requireAuth, makeLimiter } = require("../auth");
const router = express.Router();

const limiter = makeLimiter();

const publicUser = (u) => ({
  id: u.id,
  email: u.email,
  role: u.role,
  name: u.name,
  employee_id: u.employee_id,
  pod_id: u.pod_id,
  brand_id: u.brand_id,
  brand: u.brand,
});

// LOGIN
router.post("/login", async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const key = req.ip + "|" + email;

  const wait = limiter.check(key);
  if (wait) return res.status(429).json({ error: `Too many wrong attempts. Please try again in ${wait} minute${wait > 1 ? "s" : ""}.` });

  try {
    const [rows] = await pool.query(
      `SELECT u.id, u.email, u.role, u.password_hash, u.employee_id, u.brand_id,
              COALESCE(e.name, b.name) AS name, e.pod_id, b.name AS brand
       FROM users u
       LEFT JOIN employees e ON e.id = u.employee_id
       LEFT JOIN brands b ON b.id = u.brand_id
       WHERE u.email = ?`,
      [email]
    );
    const user = rows[0];
    const good = await checkPassword(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !good) {
      limiter.fail(key);
      return res.status(401).json({ error: "Wrong email or password" }); // dono ke liye ek hi message
    }
    limiter.reset(key);
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    handleError(res, err, "log in");
  }
});

// Main kaun hoon
router.get("/me", requireAuth, (req, res) => res.json(publicUser(req.user)));

// Apna password badalna
router.post("/change-password", requireAuth, async (req, res) => {
  const { current_password, new_password } = req.body;
  if (typeof new_password !== "string" || new_password.length < 8)
    return res.status(400).json({ error: "The new password must be at least 8 characters" });
  try {
    const [rows] = await pool.query("SELECT password_hash FROM users WHERE id = ?", [req.user.id]);
    if (!(await checkPassword(String(current_password || ""), rows[0].password_hash)))
      return res.status(400).json({ error: "The current password is wrong" });
    if (new_password === current_password)
      return res.status(400).json({ error: "Choose a password different from the current one" });
    await pool.query("UPDATE users SET password_hash = ? WHERE id = ?", [await hashPassword(new_password), req.user.id]);
    res.json({ changed: true });
  } catch (err) {
    handleError(res, err, "change the password");
  }
});

module.exports = router;
