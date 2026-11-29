// BloodBridge API server. Run:  npm start   (default port 5000)
const fs = require("fs");
const path = require("path");
const express = require("express");
const session = require("express-session");
const { HttpError } = require("./util");

const app = express();
app.use(express.json());
app.use(session({
  secret: process.env.SECRET_KEY || "change-me-before-deploying",
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax" },
}));

// CSRF protection: every changing request must be JSON (a cross-site HTML form cannot send that).
app.use("/api", (req, res, next) =>
  req.method === "GET" || req.is("json") ? next() : next(new HttpError(400, "JSON body required.")));

["auth", "admin", "people", "stock", "requests"].forEach((name) => require("./routes/" + name)(app));

app.use("/api", (req, res, next) => next(new HttpError(404, "Not found.")));

// In production the built React app (client/dist) is served by this same server.
const dist = path.join(__dirname, "..", "client", "dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get("*", (req, res) => res.sendFile(path.join(dist, "index.html")));
}

// one place for all errors: JSON { error: "message" }
app.use((err, req, res, next) => {
  const status = err.status || (err.isDb ? 400 : 500);
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? "Something went wrong on the server." : err.message });
});

const port = process.env.PORT || 5000;
app.listen(port, () => console.log(`BloodBridge API running on http://localhost:${port}`));
