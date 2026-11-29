// Admin-only pages: users, hospitals, blood groups, alerts.
const { run, q, q1 } = require("../db");
const { hashPassword } = require("../password");
const { HttpError, wrap, auth, like, where, orderBy, int, text } = require("../util");

module.exports = (app) => {
  // ---------------- users ----------------
  app.get("/api/users", auth("admin"), wrap(async (req, res) => {
    const a = req.query, w = where();
    if (a.q) w.add("u.email ILIKE ?", like(a.q));
    if (a.role) w.add("u.role = ?::user_role", a.role);
    if (a.status) w.add("u.status = ?::user_status", a.status);
    const order = orderBy(a, { id: "u.user_id", email: "u.email", role: "u.role::text",
                               status: "u.status::text", created: "u.created_at" }, "id");
    res.json(await q(`SELECT u.user_id, u.email, u.role, u.status, u.created_at, h.name AS hospital
                      FROM users u LEFT JOIN hospitals h ON h.hospital_id = u.hospital_id
                      ${w.sql} ORDER BY ${order} LIMIT 300`, w.params));
  }));

  app.get("/api/users/:id", auth("admin"), wrap(async (req, res) => {
    const u = await q1("SELECT user_id, email, role, hospital_id, status FROM users WHERE user_id = $1", [int(req.params.id)]);
    if (!u) throw new HttpError(404, "User not found.");
    res.json(u);
  }));

  app.post("/api/users", auth("admin"), wrap(async (req, res) => {
    const b = req.body;
    if (!b.password) throw new HttpError(400, "Password is required.");
    await run(`INSERT INTO users (email, password_hash, role, hospital_id, status)
               VALUES ($1, $2, $3::user_role, $4, $5::user_status)`,
      [text(b.email).toLowerCase(), await hashPassword(b.password), b.role, b.hospital_id || null, b.status || "active"]);
    res.json({ ok: true, message: "User created." });
  }));

  app.put("/api/users/:id", auth("admin"), wrap(async (req, res) => {
    const id = int(req.params.id), b = req.body;
    const u = await q1("SELECT * FROM users WHERE user_id = $1", [id]);
    if (!u) throw new HttpError(404, "User not found.");
    const role = u.role === "donor" ? "donor" : b.role;
    const hospital = role === "staff" ? (b.hospital_id || null) : null;
    await run(`UPDATE users SET email = $1, role = $2::user_role, hospital_id = $3, status = $4::user_status
               WHERE user_id = $5`, [text(b.email).toLowerCase(), role, hospital, b.status, id]);
    if (b.password) await run("UPDATE users SET password_hash = $1 WHERE user_id = $2", [await hashPassword(b.password), id]);
    res.json({ ok: true, message: "User updated." });
  }));

  app.delete("/api/users/:id", auth("admin"), wrap(async (req, res) => {
    const id = int(req.params.id);
    if (id === req.session.user.user_id) throw new HttpError(400, "You cannot delete your own account.");
    await run("DELETE FROM users WHERE user_id = $1", [id]);
    res.json({ ok: true, message: "User deleted." });
  }));

  // ---------------- hospitals ----------------
  app.get("/api/hospitals", auth("admin"), wrap(async (req, res) => {
    const a = req.query, w = where();
    if (a.q) w.add("(h.name ILIKE ? OR h.address ILIKE ?)", like(a.q), like(a.q));
    if (a.city) w.add("h.city = ?", a.city);
    const order = orderBy(a, { id: "h.hospital_id", name: "h.name", city: "h.city", requests: "requests" }, "name");
    res.json(await q(`SELECT h.*, COUNT(r.request_id) AS requests
                      FROM hospitals h LEFT JOIN blood_requests r ON r.hospital_id = h.hospital_id
                      ${w.sql} GROUP BY h.hospital_id ORDER BY ${order}`, w.params));
  }));

  app.get("/api/hospitals/:id", auth("admin"), wrap(async (req, res) => {
    const h = await q1("SELECT * FROM hospitals WHERE hospital_id = $1", [int(req.params.id)]);
    if (!h) throw new HttpError(404, "Hospital not found.");
    res.json(h);
  }));

  app.post("/api/hospitals", auth("admin"), wrap(async (req, res) => {
    const b = req.body;
    await run("INSERT INTO hospitals (name, city, address, phone) VALUES ($1, $2, $3, $4)",
      [text(b.name), text(b.city), text(b.address), text(b.phone)]);
    res.json({ ok: true, message: "Hospital added." });
  }));

  app.put("/api/hospitals/:id", auth("admin"), wrap(async (req, res) => {
    const b = req.body;
    await run("UPDATE hospitals SET name = $1, city = $2, address = $3, phone = $4 WHERE hospital_id = $5",
      [text(b.name), text(b.city), text(b.address), text(b.phone), int(req.params.id)]);
    res.json({ ok: true, message: "Hospital updated." });
  }));

  app.delete("/api/hospitals/:id", auth("admin"), wrap(async (req, res) => {
    await run("DELETE FROM hospitals WHERE hospital_id = $1", [int(req.params.id)]);
    res.json({ ok: true, message: "Hospital deleted." });
  }));

  // ---------------- blood groups ----------------
  app.get("/api/blood-groups", auth("admin"), wrap(async (req, res) =>
    res.json(await q("SELECT * FROM v_stock_summary ORDER BY group_name"))));

  app.put("/api/blood-groups/:id", auth("admin"), wrap(async (req, res) => {
    await run("UPDATE blood_groups SET min_stock_level = $1 WHERE blood_group_id = $2",
      [int(req.body.min_stock_level), int(req.params.id)]);
    res.json({ ok: true, message: "Minimum stock level updated." });
  }));

  // ---------------- alerts ----------------
  app.get("/api/alerts", auth("admin", "staff"), wrap(async (req, res) => {
    const filter = req.query.show === "all" ? "" : "WHERE NOT a.is_resolved";
    res.json(await q(`SELECT a.*, bg.group_name FROM stock_alerts a
                      JOIN blood_groups bg ON bg.blood_group_id = a.blood_group_id
                      ${filter} ORDER BY a.is_resolved, a.created_at DESC LIMIT 200`));
  }));

  app.post("/api/alerts/refresh", auth("admin"), wrap(async (req, res) => {
    await run("CALL sp_refresh_stock()");
    res.json({ ok: true, message: "Stock refreshed: expired units marked, eligibility and alerts updated." });
  }));

  app.post("/api/alerts/:id/resolve", auth("admin"), wrap(async (req, res) => {
    await run("UPDATE stock_alerts SET is_resolved = TRUE WHERE alert_id = $1", [int(req.params.id)]);
    res.json({ ok: true, message: "Alert resolved." });
  }));
};
