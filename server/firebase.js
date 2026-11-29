const admin = require("firebase-admin");

let app;
function getFirebaseAdmin() {
  if (app) return admin;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (raw) {
    let credentials;
    try { credentials = JSON.parse(raw); }
    catch { throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must contain valid JSON."); }
    app = admin.initializeApp({ credential: admin.credential.cert(credentials) });
  } else {
    // Supports GOOGLE_APPLICATION_CREDENTIALS or the host's default service identity.
    app = admin.initializeApp({ credential: admin.credential.applicationDefault() });
  }
  return admin;
}

async function verifyFirebaseToken(req) {
  const header = req.headers.authorization || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) { const e = new Error("Firebase sign-in token is required."); e.status = 401; throw e; }
  try { return await getFirebaseAdmin().auth().verifyIdToken(match[1], true); }
  catch { const e = new Error("Firebase token is invalid or expired. Please log in again."); e.status = 401; throw e; }
}

module.exports = { verifyFirebaseToken };
