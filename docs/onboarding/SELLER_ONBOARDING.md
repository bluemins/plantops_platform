# Onboarding a new plant: seller's checklist

**For:** Rocky (super_admin, the seller). **Goal:** a new plant owner logs in and starts using PlantOps in one day.
Background and prices: [SELLING_PLAN.md](../SELLING_PLAN.md). What you hand to the plant owner:
[PLANT_OWNER_GUIDE.md](PLANT_OWNER_GUIDE.md).

A new plant is **only new rows in the shared database**. No Railway work, no deploy, no DNS, no extra cost.

---

## Before the call (10 minutes)

Collect from the plant owner:

| What | Example | Needed for |
|---|---|---|
| Plant name | Sri Ganga Aqua | Login screens, tiles |
| Owner's name, mobile, username they want | Ramesh, 98xxxxxxxx, `ramesh` | First login |
| Which modules they want | Floor Stock, Sales, Attendance | The plan |
| How many staff will log in | 8 | `max_users` (default plan cap: 15) |
| Logo (PNG / JPG ≤ 300 KB) and brand colour | `#0e7490` | Their look (optional, they can add it later) |
| GSTIN, address, phone | | GST bills, Business details |
| Renewal date | the 1st of next month | Renewal reminders |

**Pick a plant code:** 3 digits, the next free one (001 = Bluemins, 999 = demo). The plant types it at every login.

> Show the product in **plant 999 ("Sample RO Plant")**, never in plant 001. Demos at a real plant stay in its
> history for good (most tables are append-only).

---

## Step 1: Create the plant (5 minutes)

1. Open `https://app.bluemins.life/super` and log in.
2. **New plant** → fill in:
   - Plant code and name
   - **Plan:** plan name, the modules they bought, max users, renews on; storage limits (MB) for the modules that keep
     files (Document Store, Complaint Box, Attendance, Job applications, Sales, Floor Stock). Start with ~200 MB each.
   - **First owner:** name, username, mobile. Write down the **temporary password** shown once.
   - Business details (logo, colour, address) if you have them.
3. Save. The plant appears in the plants list.

**Do not switch on for an outside plant (yet):** the WhatsApp bot, the customer app (Bluemins Connect / Drop), the
WhatsApp thank-you / reminders (Twilio), Job applications' bare address. These are set up for plant 001 only
(SELLING_PLAN P4, P5). Job applications itself can be switched on: their page is `jobs.bluemins.life/<plant code>`.

## Step 2: Hand over the login (2 minutes)

Send the owner (WhatsApp is fine):

```
PlantOps login
Address: https://app.bluemins.life
Plant code: 0xx
Username: ramesh
Temporary password: ********  (you will choose your own at first login, min 10 characters)
```

plus the file [PLANT_OWNER_GUIDE.md](PLANT_OWNER_GUIDE.md) (or a PDF of it).

## Step 3: First session with the owner (1–2 hours, on a call or on site)

Do these **with** the owner, on their phone and PC:

1. They log in, set their own password.
2. **Business details** (`/admin/business`): logo, brand colour, address, phone, GSTIN, customer support phone and hours.
3. **Products** (on Business details): every product they sell, with size, units per pack, pack type, **HSN and GST
   rate**. Sales and Floor Stock read products from here.
4. **Manage users** (`/admin/users`): add each staff member with their role (Store keeper, Order desk, Accounts, Plant
   staff …). Each gets a temporary 6-digit PIN, shown once. Tick "Gets alerts" for a manager.
5. **Install the app on their phone** (Chrome → Add to Home screen, or the staff APK) and turn on phone notifications;
   press "Send a test to this phone".
6. Open **Business details → Setup checklist** together: it lists what is left per module, live. Do the first items
   for each module now (below).

## Step 4: Module first steps (same session or the next day)

| Module | First steps | Where |
|---|---|---|
| Floor Stock | Sections & items → "Use the starter list", edit; set limits; first count | Floor Stock → ⚙ Set up sections |
| Sales | Rates per product; customers (type in or CSV upload); Bill settings; GST invoice series if they bill GST | Sales → Rates, Customers |
| Attendance & Salary | Location & QR (stand at the plant, save, print the QR); salary per Plant staff person | Attendance → Settings, Staff |
| Document Store | Add licences with expiry dates (FSSAI, BIS, pollution board …) and responsible person | Document Store → Add |
| Complaint Box | Item list → starter list | Complaint Box → ⚙ Item list |
| Lab Records | Daily checks and limits; FSSAI forms | Lab Records → Settings |
| Job applications | Openings; print the QR poster | Job applications → Openings |

**Data imports** (only if they have the data): Zoho items / contacts / invoices / payments, 20 L customer list,
customer CSV. Do them yourself with the owner watching; check each preview's totals against their old system before
confirming.

## Step 5: After the first week

- [ ] Open the plant on **super_admin → Dashboard** (read-only, logged; the owner sees "PlantOps support viewed …").
      Are counts / orders / attendance being entered?
- [ ] Setup checklist mostly green?
- [ ] Note the **hours spent** on setup and support this month (SELLING_PLAN S4: target < 2–3 h / month per plant).
- [ ] Send the invoice by hand (no billing in the app). Renewal reminders come to the owner from the renewal date.

## Changing things later

| Need | Where |
|---|---|
| Add a module, change user cap or storage | super_admin → the plant → Plan |
| Owner forgot password | super_admin → the plant → user → Reset (temporary) |
| Staff forgot PIN | The owner does it on Manage users (or you, as above) |
| Suspend a plant (unpaid) | super_admin → the plant → Suspend (everyone is logged out; data kept) |
| Plant wants its own domain | HANDBOOK section 5 (only as a paid Dedicated copy) |

## Known gaps to mention honestly

- The addresses say **bluemins.life** and the staff APK is named **PureVibe** (SELLING_PLAN P6: a neutral domain is
  recommended before the first outside plant).
- GST invoices and GSTR-1 files are made from the plant's own settings: **the plant checks its invoices and filings**.
- Data is stored in **Singapore**; other plants cannot see it (row-level security); they can export CSVs if they leave.
- Support is one person: state the hours (recommended Mon–Sat 10:00–18:00).
