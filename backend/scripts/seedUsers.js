// Demo logins banata hai. Chalane ka tareeka:   node scripts/seedUsers.js MyStrongPassword1
// Ye sirf testing ke liye hai. Asli use mein har insaan ko alag password do (Users screen se).
require("dotenv").config();
const pool = require("../db");
const { hashPassword } = require("../auth");

async function main() {
  const password = process.argv[2];
  if (!password || password.length < 8) {
    console.error("Usage: node scripts/seedUsers.js <password of at least 8 characters>");
    process.exit(1);
  }
  const hash = await hashPassword(password);

  // (employee ka naam, role) - role employee ki role se tay hota hai
  const [emps] = await pool.query(
    "SELECT id, name, email, role FROM employees WHERE role = 'manager' OR name IN ('Neha Kulkarni','Anjali Mehta','Amit Verma') ORDER BY id"
  );
  const made = [];
  for (const e of emps) {
    const role = e.role === "manager" ? "manager" : e.role === "pod_lead" ? "pod_lead" : "employee";
    const [r] = await pool.query(
      "INSERT IGNORE INTO users (email, password_hash, role, employee_id) VALUES (?, ?, ?, ?)",
      [e.email, hash, role, e.id]
    );
    made.push([e.email, role, r.affectedRows ? "created" : "already existed"]);
  }
  const [brands] = await pool.query("SELECT id, name FROM brands WHERE name = 'Fable Toys'");
  for (const b of brands) {
    const email = "fable.toys@brand.example";
    const [r] = await pool.query(
      "INSERT IGNORE INTO users (email, password_hash, role, brand_id) VALUES (?, ?, 'brand_viewer', ?)",
      [email, hash, b.id]
    );
    made.push([email, "brand_viewer", r.affectedRows ? "created" : "already existed"]);
  }
  console.table(made.map(([email, role, state]) => ({ email, role, state })));
  await pool.end();
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
