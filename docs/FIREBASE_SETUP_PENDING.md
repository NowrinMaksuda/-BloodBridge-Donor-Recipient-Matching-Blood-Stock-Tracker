# Firebase Authentication Setup

The application now uses Firebase Authentication for email/password sign-in, donor account creation, email verification, and password reset. PostgreSQL remains the source of truth for BloodBridge roles and donor/application data. Existing admin/staff/donor accounts are linked by verified email on first Firebase login; role values are never accepted from the browser.

## 1. Firebase Console
1. Create a Firebase project at https://console.firebase.google.com/.
2. Add a Web App and copy its Firebase config values.
3. In Authentication > Sign-in method, enable Email/Password.
4. In Authentication > Settings > Authorized domains, ensure `localhost` is present for local development.
5. In Authentication > Templates, customize the email verification and password reset messages if desired.

## 2. Client config
Copy `client/.env.example` to `client/.env` and fill in all six `VITE_FIREBASE_*` values from the Web App config. Never put a service-account private key in the client `.env`.

## 3. Server credentials
In Firebase Console > Project settings > Service accounts, generate a private key for a service account. Keep this JSON private. In PowerShell, set it for the current terminal session (replace the path):

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\secure\bloodbridge-firebase-service-account.json"
```

Alternatively set `FIREBASE_SERVICE_ACCOUNT_JSON` to the full JSON string in a secure environment. Do not commit or share this key.

## 4. Existing PostgreSQL database
Run `database/07_firebase_auth.sql` once in pgAdmin Query Tool while connected to the existing `bloodbridge` database. This is an additive migration: it adds a nullable Firebase UID and a unique index. It does not drop tables or modify existing records. Do NOT run `00_run_all.sql` or `01_schema.sql` against an existing database.

## 5. Install and run
Backend terminal (from `server`):

```powershell
npm install
npm start
```

Frontend terminal (from `client`):

```powershell
npm install
npm run dev
```

Open `http://localhost:5173`. New donor registration sends a verification email. The user must verify the email before login. Existing staff/admin accounts must first be added in Firebase Authentication with the same email address as their PostgreSQL account (Firebase Console > Authentication > Users > Add user). On their first login through the app, an unverified account is sent a verification email automatically. After verification, they can log in; their application role continues to come from PostgreSQL.

## Important notes
- Firebase email/password accounts are separate from PostgreSQL records; this integration links them using verified email and stores the Firebase UID.
- Admin and staff accounts are not self-registered. They must already exist in the PostgreSQL `users` table.
- Password reset is sent by Firebase; it resets the Firebase password.
- The old `/api/login` and `/api/register` endpoints remain for compatibility but the React UI now uses Firebase endpoints. Remove or disable legacy endpoints before production if they are no longer required.
- Set a strong `SECRET_KEY` for Express sessions before deployment and serve the app over HTTPS.
