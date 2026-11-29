// Login, logout, register, dropdown options and the three dashboards.
const { run, q, q1 } = require("../db");
const { hashPassword, checkPassword } = require("../password");
const { HttpError, wrap, auth, groups, hospitalsList, text } = require("../util");

module.exports = (app) => {
  // Firebase ID tokens are verified server-side; PostgreSQL remains the source of application roles.
  app.post("/api/firebase/session", wrap(async (req, res) => {
    const { verifyFirebaseToken } = require("../firebase");
    const decoded = await verifyFirebaseToken(req);
    if (!decoded.email || !decoded.email_verified) throw new HttpError(403, "Please verify your email address before logging in.");
    const email = text(decoded.email).toLowerCase();
    const row = await q1(
      `SELECT u.user_id, u.email, u.role, u.hospital_id, u.status, d.donor_id, d.full_name, h.name AS hospital_name
       FROM users u LEFT JOIN donors d ON d.user_id = u.user_id
       LEFT JOIN hospitals h ON h.hospital_id = u.hospital_id
       WHERE LOWER(u.email) = $1`, [email]);
    if (!row) throw new HttpError(403, "No BloodBridge account is linked to this email. Donors must register first; staff/admin accounts must be created by an administrator.");
    if (row.status !== "active") throw new HttpError(403, "This account is inactive. Contact the administrator.");
    // Link only verified Firebase identities. Never assign or change an application role from client input.
    await run("UPDATE users SET firebase_uid = $1 WHERE user_id = $2 AND (firebase_uid IS NULL OR firebase_uid = $1)", [decoded.uid, row.user_id]);
    const linked = await q1("SELECT firebase_uid FROM users WHERE user_id = $1", [row.user_id]);
    if (!linked || linked.firebase_uid !== decoded.uid) throw new HttpError(409, "This BloodBridge account is already linked to another Firebase account.");
    req.session.user = { user_id: row.user_id, email: row.email, role: row.role, hospital_id: row.hospital_id, donor_id: row.donor_id, name: row.full_name || row.hospital_name || "Administrator" };
    res.json(req.session.user);
  }));

  app.post("/api/firebase/register", wrap(async (req, res) => {
    const { verifyFirebaseToken } = require("../firebase");
    const decoded = await verifyFirebaseToken(req);
    if (!decoded.email) throw new HttpError(403, "A verified Firebase email address is required.");
    const b = req.body;
    const email = text(decoded.email).toLowerCase();
    const name = text(b.full_name);
    const city = text(b.city);
    if (!name || !city || !b.date_of_birth || !b.gender || !b.group_name) throw new HttpError(400, "Please complete all required donor profile fields.");
    const group = await q1("SELECT blood_group_id FROM blood_groups WHERE group_name = $1", [text(b.group_name)]);
    if (!group) throw new HttpError(400, "Please select a valid blood group.");
    const exists = await q1("SELECT user_id FROM users WHERE LOWER(email) = $1", [email]);
    if (exists) throw new HttpError(409, "A BloodBridge account already exists for this email. Please log in.");
    const crypto = require("crypto");
    const { hashPassword } = require("../password");
    const internalHash = await hashPassword(crypto.randomBytes(48).toString("hex"));
    const created = await q1(
      `WITH new_user AS (
         INSERT INTO users (email, password_hash, role, firebase_uid)
         VALUES ($1, $2, 'donor', $3) RETURNING user_id
       )
       INSERT INTO donors (user_id, blood_group_id, full_name, gender, date_of_birth, phone, city)
       SELECT user_id, $4, $5, $6::gender_type, $7::date, $8, $9 FROM new_user
       RETURNING donor_id, user_id, full_name`,
      [email, internalHash, decoded.uid, group.blood_group_id, name, b.gender, b.date_of_birth, text(b.phone), city]);
    if (!created) throw new HttpError(500, "Could not create donor profile.");
    res.json({ ok: true, message: "Donor profile created. Verify your email, then log in." });
  }));
  app.post("/api/logout", (req, res) => req.session.destroy(() => res.json({ ok: true })));

  // Who am I? (the React app calls this when it opens)
  app.get("/api/me", (req, res) => res.json(req.session.user || null));

  // Blood groups are public (the register page needs them).
  app.get("/api/groups", wrap(async (req, res) => res.json(await groups())));

  // Dropdown data for filter bars and forms.
  app.get("/api/options", auth(), wrap(async (req, res) => {
    res.json({
      groups: await groups(),
      hospitals: await hospitalsList(),
      donor_cities: (await q("SELECT DISTINCT city FROM donors ORDER BY city")).map((r) => r.city),
      hospital_cities: (await q("SELECT DISTINCT city FROM hospitals ORDER BY city")).map((r) => r.city),
    });
  }));

  // ---------------- dashboards ----------------
  app.get("/api/dashboard/admin", auth("admin"), wrap(async (req, res) => {
    const stats = await q1(`SELECT
        (SELECT COUNT(*) FROM donors)                                   AS donors,
        (SELECT COUNT(*) FROM donors WHERE is_eligible)                 AS eligible,
        (SELECT COUNT(*) FROM hospitals)                                AS hospitals,
        (SELECT COUNT(*) FROM blood_units
          WHERE status = 'available' AND expiry_date >= CURRENT_DATE)   AS units,
        (SELECT COUNT(*) FROM blood_requests
          WHERE status = 'pending')                                     AS open_requests,
        (SELECT COUNT(*) FROM stock_alerts WHERE NOT is_resolved)       AS alerts`);
    res.json({
      stats,
      stock: await q("SELECT * FROM v_stock_summary ORDER BY group_name"),
      // One row per real request status (always all three), with units requested vs units actually
      // allocated (reserved or issued) taken from request_allocations. Released units do not count.
      by_status: await q(`SELECT s.status,
                                 COUNT(r.request_id)                    AS n,
                                 COALESCE(SUM(r.units_needed), 0)       AS units_requested,
                                 COALESCE(SUM(a.units), 0)              AS units_allocated
                          FROM unnest(enum_range(NULL::request_status)) AS s(status)
                          LEFT JOIN blood_requests r ON r.status = s.status
                          LEFT JOIN (SELECT request_id, COUNT(*) AS units
                                     FROM request_allocations WHERE status <> 'released'
                                     GROUP BY request_id) a ON a.request_id = r.request_id
                          GROUP BY s.status
                          ORDER BY array_position(enum_range(NULL::request_status), s.status)`),
      monthly: await q(`SELECT TO_CHAR(DATE_TRUNC('month', donation_date), 'YYYY-MM') AS month, COUNT(*) AS n,
                               SUM(volume_ml) AS ml
                        FROM donations WHERE status = 'completed'
                        GROUP BY 1 ORDER BY 1 DESC LIMIT 6`),
      cities: await q("SELECT city, COUNT(*) AS n FROM donors GROUP BY city ORDER BY n DESC, city"),
      alerts: await q(`SELECT a.alert_id, bg.group_name, a.units_available, a.alert_type, a.created_at
                       FROM stock_alerts a JOIN blood_groups bg ON bg.blood_group_id = a.blood_group_id
                       WHERE NOT a.is_resolved ORDER BY a.created_at DESC LIMIT 6`),
      urgent: await q(`SELECT * FROM v_request_overview
                       WHERE status = 'pending'
                       ORDER BY CASE urgency WHEN 'critical' THEN 1 WHEN 'urgent' THEN 2 ELSE 3 END, required_by
                       LIMIT 5`),
    });
  }));

  app.get("/api/dashboard/staff", auth("staff"), wrap(async (req, res) => {
    const hid = req.session.user.hospital_id;
    res.json({
      stats: await q1(`SELECT COUNT(*) AS total,
                              COUNT(*) FILTER (WHERE status = 'pending')    AS open,
                              COUNT(*) FILTER (WHERE status = 'fulfilled')  AS fulfilled,
                              COUNT(*) FILTER (WHERE status = 'cancelled')  AS cancelled
                       FROM blood_requests WHERE hospital_id = $1`, [hid]),
      stock: await q("SELECT * FROM v_stock_summary ORDER BY group_name"),
      recent: await q(`SELECT * FROM v_request_overview WHERE hospital_id = $1
                       ORDER BY request_date DESC LIMIT 6`, [hid]),
    });
  }));

  app.get("/api/dashboard/donor", auth("donor"), wrap(async (req, res) => {
    const did = req.session.user.donor_id;
    const profile = await q1(`SELECT d.*, bg.group_name,
                                     CASE WHEN d.last_donation_date IS NULL THEN NULL
                                          ELSE d.last_donation_date + 90 END AS next_eligible,
                                     fn_is_donor_eligible(d.donor_id) AS can_donate_now
                              FROM donors d JOIN blood_groups bg ON bg.blood_group_id = d.blood_group_id
                              WHERE d.donor_id = $1`, [did]);
    res.json({
      profile,
      history: await q(`SELECT donation_id, donation_date, volume_ml, hemoglobin, status
                        FROM donations WHERE donor_id = $1 ORDER BY donation_date DESC`, [did]),
      calls: await q(`SELECT c.contact_id, c.contacted_at, c.response, r.request_id, r.urgency, r.units_needed,
                             r.required_by, r.status AS request_status, h.name AS hospital, h.city, h.phone
                      FROM donor_contact_log c
                      JOIN blood_requests r ON r.request_id = c.request_id
                      JOIN hospitals h      ON h.hospital_id = r.hospital_id
                      WHERE c.donor_id = $1 ORDER BY c.contacted_at DESC`, [did]),
      needed: await q(`SELECT h.name AS hospital, h.city, r.units_needed, r.urgency, r.required_by
                       FROM blood_requests r JOIN hospitals h ON h.hospital_id = r.hospital_id
                       WHERE r.blood_group_id = $1 AND r.status = 'pending'
                       ORDER BY (LOWER(h.city) = LOWER($2)) DESC, r.required_by LIMIT 8`,
                      [profile.blood_group_id, profile.city]),
      stats: await q1(`SELECT COUNT(*) FILTER (WHERE status = 'completed') AS donations,
                              COALESCE(SUM(volume_ml) FILTER (WHERE status = 'completed'), 0) AS ml
                       FROM donations WHERE donor_id = $1`, [did]),
    });
  }));
};
