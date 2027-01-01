require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { assertConfigured, requireAuth, requireRole, managerForWrites } = require("./auth");

assertConfigured(); // JWT_SECRET na ho to yahin ruk jao, saaf message ke saath

const app = express();
app.disable("x-powered-by");
// Sirf apni website ko browser se baat karne do (ye asli suraksha nahi, asli suraksha neeche token + role check hai)
app.use(cors({ origin: process.env.CORS_ORIGIN || "http://localhost:5173" }));
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

// Login (public). Iske andar /me aur /change-password khud login maangte hain.
app.use("/api/auth", require("./routes/auth"));

// Iske neeche har route par login zaroori hai
app.use("/api", requireAuth);

const manager = requireRole("manager");

// Setup: sirf manager (holidays sab dekh sakte hain, badal sirf manager sakta hai)
app.use("/api/brands", manager, require("./routes/brands"));
app.use("/api/processes", manager, require("./routes/processes"));
app.use("/api/pods", manager, require("./routes/pods"));
app.use("/api/employees", manager, require("./routes/employees"));
app.use("/api/assignments", manager, require("./routes/assignments"));
app.use("/api/holidays", managerForWrites, require("./routes/holidays"));
app.use("/api/users", manager, require("./routes/users"));
app.use("/api/issues", manager, require("./routes/issues"));

// In routes ke andar har route ka apna role check hai
app.use("/api/rosters", require("./routes/rosters"));
app.use("/api/leaves", require("./routes/leaves"));
app.use("/api/compoffs", require("./routes/compoffs"));

app.listen(5000, () => console.log("Server running on port 5000"));
