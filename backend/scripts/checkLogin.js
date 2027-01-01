// Login kyun nahi chal raha, ye batata hai.   node scripts/checkLogin.js email@example.com apnaPassword
// Ye kuch badalta nahi, sirf jaanch karta hai (hash ya password kahin chhapta nahi).
require("dotenv").config();
const pool = require("../db");
const { checkPassword } = require("../auth");

async function main() {
  const [email, password] = process.argv.slice(2);
  if (!email || !password) {
    console.log("Usage: node scripts/checkLogin.js <email> <password>");
    process.exit(1);
  }
  console.log(`Database: ${process.env.DB_NAME} on port ${process.env.DB_PORT}`);

  const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM users");
  console.log(`Logins in this database: ${n}`);

  const wanted = email.trim().toLowerCase();
  const [rows] = await pool.query("SELECT id, email, role, password_hash FROM users WHERE email = ?", [wanted]);
  if (rows.length === 0) {
    console.log(`\nRESULT: there is NO login with the email "${wanted}".`);
    const [all] = await pool.query("SELECT email, role FROM users ORDER BY id LIMIT 10");
    if (all.length) {
      console.log("Emails that do exist:");
      console.table(all);
    } else {
      console.log("The users table is empty. Run:  node scripts/seedUsers.js <password>");
    }
  } else {
    const ok = await checkPassword(password, rows[0].password_hash);
    console.log(`\nLogin found (role: ${rows[0].role}).`);
    console.log(ok ? "RESULT: the password is CORRECT. The login should work." : "RESULT: the password is WRONG for this login. Run:  node scripts/setPassword.js <email> <new password>");
  }
  await pool.end();
}
main().catch((e) => {
  console.error("Error:", e.message);
  process.exit(1);
});
