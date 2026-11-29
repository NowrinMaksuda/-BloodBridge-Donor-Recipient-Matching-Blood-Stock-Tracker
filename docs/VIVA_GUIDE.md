# BloodBridge — Viva Guide (simple Bangla / Banglish)

## 1. Project explanation (about one minute)

BloodBridge is a blood bank management system. It manages donors, hospitals, donations, blood stock and hospital blood requests. The system checks donor eligibility using the 90-day rule, creates stock alerts when available blood goes below the minimum level, and allocates the blood units that expire first. There are three roles: Admin, Hospital Staff and Donor. The frontend uses React, the backend uses Node.js and Express, and PostgreSQL stores the data.

## 2. Three user roles

- **Admin:** manages users, hospitals, blood groups, donors, donations, stock, requests and alerts.
- **Hospital Staff:** manages their hospital's requests, views stock, records donations and contacts matching donors.
- **Donor:** views their profile, donation history and emergency contact requests.

## 3. Stock: keep the explanation simple

The stock screen shows each blood group and its available units. The system compares the available count with the minimum stock level configured by the Admin.

Only three summary labels are used:
- **Normal:** available units are at or above the minimum.
- **Low Stock:** available units are below the minimum but greater than zero.
- **Out of Stock:** no usable units are available.

A blood unit is counted as available only when its status is `available` and its expiry date has not passed. Reserved, used and expired units are not counted as available.

## 4. Why IDs still exist in the database

Primary keys and foreign keys are necessary for relationships and safe updates. For example, a donor profile links to a user account, and a blood unit links to a donation. These identifiers are kept internally by PostgreSQL and the API. They are not shown as unnecessary columns in the main user-facing tables. The user sees meaningful values such as donor name, blood group, hospital name and dates.

## 5. Blood allocation (FEFO)

FEFO means First Expiry, First Out. When a hospital request is allocated, the database selects matching available blood units in ascending expiry-date order. The unit with the nearest expiry date is selected first. A database-level unique partial index prevents the same unit from being actively reserved or issued to two requests.

## 6. Database objects

- `users`: login account and role.
- `donors`: donor profile and eligibility information.
- `hospitals`: hospital information.
- `blood_groups`: the eight blood groups and each group's minimum stock.
- `donations`: donation date, volume, haemoglobin and status.
- `blood_units`: each physical blood bag and its expiry date.
- `blood_requests`: hospital blood requests.
- `request_allocations`: junction table connecting requests and blood units.
- `donor_contact_log`: junction table connecting requests and donors.
- `stock_alerts`: low-stock and expiry alerts.

## 7. Main database rules

- A completed donation must satisfy the haemoglobin rule.
- A donor cannot complete another donation within 90 days.
- A completed donation creates a blood unit with a 42-day expiry period.
- Low stock creates an alert; the alert is resolved when stock returns to the minimum.
- Allocation reserves a unit; issuing marks it used; releasing returns an unexpired unit to available stock.
- Emergency donor matching checks the requested blood group, active account, eligibility and (by default) the hospital's city.

## 8. Authentication note

The supplied project currently uses Express sessions and PostgreSQL password hashes. Firebase Web App configuration has not yet been created, so Firebase Authentication and password-reset email are not active in this package. Do not tell the examiner that Firebase is implemented until the Firebase client configuration, private Firebase Admin credentials, token verification and end-to-end tests have all been completed.

## 9. Useful viva answers

**Why PostgreSQL?** It supports relational tables, constraints, joins, transactions, functions, procedures and triggers.

**Why keep IDs if users do not see them?** IDs uniquely identify database records and maintain relationships. Hiding them from the UI does not mean removing them from the database.

**What is a trigger?** A database program that runs automatically when a specified insert, update or delete happens.

**What is a stored procedure?** A reusable database operation that can perform a sequence of actions, such as allocating blood units.

**What is FEFO?** First Expiry, First Out. Blood that expires sooner is allocated first.

**How is access controlled?** The server checks the authenticated session and the user's role before allowing protected API actions.

## 10. Before demonstration

1. Use a backup or a separate test database.
2. Start PostgreSQL.
3. Start the Express server from `server`.
4. Start Vite from `client`.
5. Test one account for each role.
6. Demonstrate one request, allocation, stock update and alert.
7. Do not run the destructive fresh-install SQL against a database containing real records.
