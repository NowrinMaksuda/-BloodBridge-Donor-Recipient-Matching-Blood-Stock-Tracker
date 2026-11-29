# BloodBridge — corrected project package

## Important database safety note

`database/01_schema.sql` starts with `DROP SCHEMA public CASCADE`. It is intended **only for a brand-new/empty BloodBridge database** and will delete existing objects in the selected database. Never run `00_run_all.sql` against a database containing real donor, hospital, donation or stock records. Back up first.

For an existing database, review `database/06_integrity_improvements.sql` separately. It adds a database constraint preventing the same blood unit from being actively reserved or issued to more than one request. It deliberately stops if duplicate active allocations already exist.

## UI and data presentation decisions

- The interface uses a restrained red, white and charcoal palette. Green/blue dashboard level colors have been removed.
- Status labels use neutral gray; important warnings and errors use restrained red.
- Internal database identifiers remain in the database and API where relationships need them, but are not shown as table columns in the main admin, donation, stock, request and alert lists.
- Blood group names (A+, A-, B+, B-, AB+, AB-, O+, O-) are shown to people; their numeric keys remain internal.
- Stock states are kept simple: Available, Reserved, Used and Expired. Stock alerts distinguish low stock and expiry.

## Firebase status

Firebase Web App configuration has not yet been supplied. The current source package therefore retains the existing PostgreSQL/Express session authentication and is not yet switched to Firebase. Do not assume Firebase login or password reset is active in this package. To complete that migration safely, first register the Firebase Web App and provide its client configuration; backend Firebase Admin credentials must be configured privately as environment/service-account credentials and must never be committed to source control.

## Verification status

The project source has been reviewed and the UI/database integrity changes above have been applied. A live end-to-end test against your PostgreSQL database and Firebase project has not been run from this package. Run the database and API smoke tests in your own environment before submission.

# BloodBridge

Donor-recipient matching and blood stock tracking. CSE 2291 (Software Development-2, Database) project.

**Stack:** React (Vite) + Node.js / Express + PostgreSQL (PL/pgSQL). No Python.

Hospitals raise blood requests. The system allocates the oldest-expiry matching blood units, warns when stock runs low, and in an emergency finds eligible donors (same blood group, same city, 90 days since last donation) so staff can contact them.

All business rules live in the database (triggers, procedures, functions). The Express server only calls them and sends JSON; React shows it.

## Folder map

```
bloodbridge/
  database/              SQL (unchanged): schema, functions, triggers, sample data, example queries
  server/                Node.js + Express API
    index.js             starts the server, sessions, error handling
    db.js                PostgreSQL connection (node-postgres)
    password.js          password hashing (built-in scrypt)
    util.js              login/role check, filter + sort helpers
    routes/              auth.js, admin.js, people.js, stock.js, requests.js
    smoke_test.js        end-to-end test of the whole API
  client/                React app
    src/App.jsx          layout, menu, routes per role
    src/pages/           one file per group of pages
    src/FormPage.jsx     the one form used for every new / edit page
    src/ui.jsx           badges, stock tiles, filter bar, sortable headings
    src/style.css        all the styling
  docs/                  NORMALIZATION.md, VIVA_GUIDE.md
```

## Setup (about 10 minutes)

1. **Install PostgreSQL** (14 or newer) and **Node.js 18 or newer**.
2. **Create the database and load the scripts.**
   ```
   psql -U postgres -c "CREATE DATABASE bloodbridge;"
   cd database
   psql -U postgres -d bloodbridge -f 00_run_all.sql
   ```
   With pgAdmin instead: create a database called `bloodbridge`, open the Query Tool, and run `01_schema.sql`, `02_functions.sql`, `03_triggers.sql`, `04_sample_data.sql` in that order.
3. **Tell the server your database password.** Windows (cmd): `set DB_PASSWORD=YOUR_PASSWORD`. macOS / Linux: `export DB_PASSWORD=YOUR_PASSWORD`.
   (Optional: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_NAME`, or one `DATABASE_URL`.)
4. **Install and start the server** (terminal 1):
   ```
   cd server
   npm install
   npm start
   ```
5. **Install and start the React app** (terminal 2):
   ```
   cd client
   npm install
   npm run dev
   ```
   Open http://localhost:5173

**One-server mode (no second terminal):** run `npm run build` inside `client`, then `npm start` inside `server`, and open http://localhost:5000. The server serves the built React app itself.

## Demo logins (password for all: `Pass@123`)

| Role | Email |
|---|---|
| Admin | admin@bloodbridge.org |
| Hospital staff (Dhaka Medical) | staff.dmch@bloodbridge.org |
| Hospital staff (Square) | staff.square@bloodbridge.org |
| Donor (O+, Dhaka) | rahim@example.com |
| Donor (O-, eligible) | tania@example.com |

New donors can register themselves with the "Create an account" link on the login page.

## Requirement checklist

| Course requirement | Where it is |
|---|---|
| User registration / login | Register and Login pages, hashed passwords (scrypt), session cookie, every changing request must be JSON (CSRF protection) |
| Role-based access (3 roles) | `auth("admin", ...)` in `server/routes/*.js` (server side) and the role menu in `client/src/App.jsx`; admin, staff, donor see different menus and pages |
| CRUD | users, hospitals, donors, donations, blood units, blood requests, contact log |
| Search and filtering | every list page has a filter bar (name, group, city, status, date range, expiry) |
| Sorting | click any column heading |
| Dashboard / statistics | Admin dashboard (stock vs minimum, requests by status, donations per month, donors by city), staff and donor dashboards |
| 6 to 8 related tables | 10 tables |
| One-to-one | `users`-`donors`, `donations`-`blood_units` |
| One-to-many | e.g. hospitals-blood_requests, donors-donations |
| Many-to-many | `request_allocations` (requests and units), `donor_contact_log` (requests and donors) |
| Normalization | `docs/NORMALIZATION.md` |
| SQL query types | `database/05_queries.sql` |
| At least 2 to 3 subqueries | section 6 of `05_queries.sql` |
| At least 2 procedures / functions | `fn_is_donor_eligible`, `fn_find_emergency_donors`, `sp_allocate_units`, `sp_cancel_request`, `sp_refresh_stock`, `sp_register_donor` |
| At least 1 to 2 triggers | `trg_donation_before`, `trg_donation_after`, `trg_stock_alert`, `trg_allocation_sync` |
| Index and view (course content) | 9 indexes and `v_stock_summary`, `v_request_overview` in `01_schema.sql` |

## Business rules enforced inside the database

- A donor cannot donate twice within 90 days (trigger `trg_donation_before`).
- A completed donation automatically creates one blood unit that expires after 42 days, and updates the donor's eligibility (`trg_donation_after`).
- When usable stock of a blood group falls below its minimum, a low-stock alert opens. When it recovers, the alert closes (`trg_stock_alert`).
- Allocating a unit reserves it, issuing marks it used, releasing frees it, and the request status follows automatically (`trg_allocation_sync`).
- Allocation always picks the unit closest to expiry first (`sp_allocate_units`).

## Running the tests

`server/smoke_test.js` logs in as each role, calls every endpoint, and checks the key actions (CRUD, the 90-day trigger, hemoglobin rule, allocation, emergency matching, registration, role blocking). Reload the database first (the test creates data, so run it on fresh sample data), start the server, then:

```
cd server
node smoke_test.js
```

Use `BASE=http://localhost:5000 node smoke_test.js` if your server runs on another address.

## Pushing to GitHub

```
git init
git add .
git commit -m "BloodBridge database project"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/bloodbridge.git
git push -u origin main
```

Remember to put your group number and member names in this README before submitting.


## Firebase Authentication (new)

Firebase Authentication is used by the React login/registration screens. Follow `docs/FIREBASE_SETUP_PENDING.md` to configure the Firebase Web App and Admin service-account credentials, then run the additive migration `database/07_firebase_auth.sql` once on the existing database. PostgreSQL remains authoritative for admin/staff/donor roles and all BloodBridge records. Do not run the destructive initial schema script on an existing database.
