# Normalization of the BloodBridge database

Normalization means arranging data so every fact is stored **once**, in the right table. That avoids update, insert and delete problems. This document walks one messy sheet through 1NF, 2NF and 3NF, then checks each of the 10 final tables and lists the few places where we denormalized on purpose.

## 1. Starting point: one un-normalized sheet

A hospital could keep all blood requests in a single table like this:

| request_id | hospital_name | hospital_city | hospital_phone | blood_group | group_min_stock | units_needed | allocated_units (unit: expiry) | contacted_donors |
|---|---|---|---|---|---|---|---|---|
| 2 | Square Hospital | Dhaka | 10616 | O- | 2 | 3 | U13: 2026-12-19 | Tania (accepted) |
| 3 | CMCH | Chattogram | 031-630000 | O+ | 3 | 2 | U10: 2026-12-11, U12: 2026-12-16 | Mitu (declined), Sadia (no reply) |

Problems:

- **Update anomaly:** the hospital's phone is repeated on every request. Change it and you must edit many rows.
- **Insert anomaly:** you cannot save a hospital until it has made a request.
- **Delete anomaly:** deleting a hospital's last request deletes all knowledge of that hospital.
- Cells hold lists (`U10, U12`), so you cannot search or join on them.

## 2. First Normal Form (1NF): atomic values, no repeating groups

Rule: every cell holds one value, every row is unique, no repeating groups.

The lists in `allocated_units` and `contacted_donors` break the rule. Each list item becomes its own row:

- `request_allocations(request_id, unit_id, ...)`: one row per request and unit.
- `donor_contact_log(request_id, donor_id, ...)`: one row per request and donor.

We also split composite values. The unit's expiry is its own `expiry_date` column, and the donor's name, phone and city are separate columns.

## 3. Second Normal Form (2NF): no partial dependency

Rule: 1NF, and every non-key column depends on the **whole** primary key, not just part of it. This only matters when the key is composite.

In the allocation table the key is (`request_id`, `unit_id`). Look at what depends on only half of it:

- `expiry_date` depends on `unit_id` alone, so it moves to `blood_units`.
- `hospital_name` and `units_needed` depend on `request_id` alone, so they stay in `blood_requests`.
- What genuinely depends on the pair is `allocated_at` and `status`, so only those stay in `request_allocations`.

The same split is applied to `donor_contact_log`: `contacted_at` and `response` describe the pair (request, donor), while the donor's phone and city belong to `donors`.

(In our schema the junction tables also have a surrogate key `allocation_id` / `contact_id`, plus a UNIQUE constraint on the natural pair. Both are in 2NF.)

## 4. Third Normal Form (3NF): no transitive dependency

Rule: 2NF, and no non-key column depends on another non-key column. Every non-key column must describe "the key, the whole key, and nothing but the key".

- `request_id → hospital_id → hospital_name, hospital_city, hospital_phone`. Hospital facts depend on `hospital_id`, not on the request, so they move to `hospitals`. `blood_requests` keeps only the foreign key `hospital_id`.
- `request_id → blood_group_id → group_min_stock`. The minimum stock level describes the blood group, so it moves to `blood_groups`.
- `donor_id → blood_group_id → group_name`. A donor stores only `blood_group_id`, never the group's name.
- `user_id → hospital_id → hospital data`. Staff accounts store only the foreign key.

After these three steps we reach the 10 tables of the ER diagram.

## 5. Table-by-table check

| Table | Primary key | Determines | Normal form |
|---|---|---|---|
| `hospitals` | hospital_id | name, city, address, phone | 3NF (BCNF) |
| `users` | user_id (also unique: email) | email, password_hash, role, hospital_id, status, created_at | 3NF (BCNF) |
| `blood_groups` | blood_group_id (also unique: group_name) | group_name, min_stock_level, description | 3NF (BCNF) |
| `donors` | donor_id (also unique: user_id) | blood_group_id, name, gender, DOB, phone, city, last_donation_date, is_eligible | 3NF, except the derived columns in section 6 |
| `donations` | donation_id | donor_id, date, volume, hemoglobin, status | 3NF |
| `blood_units` | unit_id (also unique: donation_id) | blood_group_id, collected_date, expiry_date, status, location | 3NF, with the choice in section 6 |
| `blood_requests` | request_id | hospital_id, requested_by, blood_group_id, units, urgency, status, dates | 3NF |
| `request_allocations` | allocation_id | request_id, unit_id, allocated_at, status | 3NF |
| `donor_contact_log` | contact_id | request_id, donor_id, contacted_at, response | 3NF |
| `stock_alerts` | alert_id | blood_group_id, units_available, alert_type, created_at, is_resolved | 3NF, with the choice in section 6 |

Other design choices that follow normalization:

- **Many-to-many links** are always split into a junction table (`request_allocations`, `donor_contact_log`). A multi-valued column would break 1NF.
- **One-to-one links** (`users`-`donors`, `donations`-`blood_units`) are enforced with `UNIQUE` on the foreign key. Login data stays apart from donor health data.
- **Lookup data** (blood groups, hospitals) lives in its own table and is referenced by id. Renaming a hospital is a one-row update.
- **Domain rules** use `ENUM` types and `CHECK` constraints (for example `hemoglobin >= 12.5` for a completed donation, and a staff user must have a hospital).

## 6. Deliberate denormalization (and why it is safe)

A strict 3NF design has no redundancy. We keep three small, controlled exceptions for speed and for history, and each one is maintained by the database itself, not by the application.

1. **`donors.last_donation_date` and `donors.is_eligible`.** The last donation date could be computed as `MAX(donation_date)` from `donations`, and eligibility is derived from it (a transitive dependency). We store both because the emergency search filters on them for every request, and recomputing across the whole donation history each time is slower. The trigger `trg_donation_after` updates both on every completed donation, and the procedure `sp_refresh_stock` recalculates `is_eligible` daily (the 90 days pass with time, not with a row change).
2. **`blood_units.blood_group_id`.** It could be reached through donation, then donor, then group. We copy it onto the unit because a unit's blood group is a fact recorded **at collection time**. It must not change if the donor's profile is edited later. It also lets stock counts run without three joins. The trigger `trg_donation_after` copies it from the donor when the unit is created.
3. **`stock_alerts.units_available`.** This is a snapshot of the count when the alert was raised, so it is history, not a duplicate of live data.

This is the usual trade-off: a little controlled redundancy, with the consistency rules moved into triggers, in exchange for faster reads.

## 7. Result

The design meets 3NF for every table except the controlled exceptions above. All repeating groups were removed (1NF), every attribute depends on the whole key (2NF), and no non-key attribute depends on another non-key attribute (3NF), apart from the documented derived values.
