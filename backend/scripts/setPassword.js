// Kisi bhi login ka password seedha badalta hai.   node scripts/setPassword.js email@example.com naya_password
// Tab kaam aata hai jab aap manager ka password bhool gayi hon.
require("dotenv").config();
const pool = require("../db");
const { hashPassword } = require("../auth");

async function main() {
  const [email, password] = process.argv.slice(2);
  if (!email || !password || password.length < 8) {
    console.log("Usage: node scripts/setPassword.js <email> <new password of at least 8 characters>");
    process.exit(1);
  }
  const [result] = await pool.query("UPDATE users SET password_hash = ? WHERE email = ?", [
    await hashPassword(password),
    email.trim().toLowerCase(),
  ]);
  console.log(result.affectedRows ? `Password changed for ${email.trim().toLowerCase()}.` : `No login with the email "${email}". Nothing changed.`);
  await pool.end();
}
main().catch((e) => {
  console.error("Error:", e.message);
  process.exit(1);
});
