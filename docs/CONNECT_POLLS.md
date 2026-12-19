# Bluemins Connect: poll bank

Written by Claude for the owner (2026-12-18). The owner asked for the polls to be written for them and is interested in
the overall answers. There is one poll a week, in the order below (16 weeks, about 4 months), and the list starts again
after that. Every poll is for brand Bluemins, open 7 days, worth 10 points (0 for Elite shops).

App limits checked: question ≤ 150 characters, 2–6 choices of ≤ 60 characters, "Other" text ≤ 100.

With 10–20 pilot shops, read the answers as what shops are telling you, not as percentages. The results page already
shows each answer with the shop's place and boxes bought, so answers can be checked against real orders.

| Week | Question | Choices | Other box | Why we ask / what to do with it |
|---|---|---|---|---|
| 1 | Which Bluemins size sells fastest in your shop? | 1 litre · 500 ml · 250 ml · All about the same | yes | Production mix per place. Compare with what each shop actually orders. |
| 2 | In the last 2 weeks, did your Bluemins stock run out before the next delivery? | No, never · Once · 2–3 times · More than 3 times | no | Lost sales. "2–3 times" or more → visit those shops more often or suggest a bigger order. |
| 3 | What is the biggest problem with water suppliers in your area? | Late delivery · Leaking or damaged bottles · Price too high · Credit too short · Hard to reach them · No problem | yes | What shops hate about suppliers, so Bluemins can be better on that. |
| 4 | How was your last Bluemins delivery? | Very good · Good · OK · It was late · Something was wrong | yes | Delivery quality. Call every shop that says "late" or "something was wrong". |
| 5 | Which other packaged water brand sells most in your shop? | Bisleri · Kinley · Aquafina · A local brand · Only Bluemins | yes | Who we compete with in each place. |
| 6 | When you order, how soon do you need the delivery? | Same day · Next day · In 2–3 days · Any day this week | no | The delivery promise to make. Ties in with Order flow check (same / next day). |
| 7 | What would help you sell more Bluemins? | Lower price · More free boxes · Faster delivery · Poster or display stand · A cooler / fridge · Longer credit | yes | Where to spend on shops: scheme, delivery or display. |
| 8 | How do your customers mostly buy water? | One bottle · 2–3 bottles · A full box · Mostly 20 L jars | no | Shop type. Box buyers point to offices / events nearby. |
| 9 | How many days do you need to pay for a delivery? | Pay on delivery · Up to 7 days · 8–15 days · 16–30 days · More than 30 days | no | Credit (udhaar) need. Compare with their real "average days to pay" on the customer page. |
| 10 | Which day of the week do you sell the most water? | Mon–Thu · Friday · Saturday · Sunday · Market (haat) day · Same every day | yes | Delivery days per route: deliver the day before their best day. |
| 11 | How do you like to place an order? | Call the plant · WhatsApp message · Delivery person asks me · In this app | no | Demand for ordering in the app (Connect C8) and the WhatsApp bot. |
| 12 | Do you keep water bottles cold for customers? | Yes, in a fridge · Yes, in a cooler · No, but I want to · No | no | Cold water sells more. "No, but I want to" = a possible cooler scheme. |
| 13 | Does your shop sell 20 litre jars? | Yes, Bluemins · Yes, another brand · No, but customers ask · No | no | 20 L demand at shops (Connect C9). |
| 14 | Which new product would you like from Bluemins? | 2 litre bottle · 5 litre can · Soda · Flavoured water · Nothing new | yes | Wish list. Only acted on when several shops in different places ask. |
| 15 | How much do you earn on one box of 1 litre ? | Under ₹20 · ₹20–40 · ₹40–60 · Over ₹60 · Prefer not to say | no | Shop margin, so price and schemes stay worth it for them. Asked late, once shops trust the app. |
| 16 | How likely are you to tell another shop to stock Bluemins? | Very likely · Likely · Not sure · Not likely | yes | Overall feeling. "Very likely" shops = ask them for a referral (Connect C4 new shops). |

## They open by themselves (owner, 2026-12-19: "I am ok with the Automatic option"; Sales v0.115.0)

Mock-up: https://claude.ai/artifact/1BdhKUP5APS75AHovr7PdJ. The list is in `apps/order-capture/src/lib/poll-bank.ts`
(this table in code; "Bluemins" is the plant's app brand there, so any plant can use it).

- **The owner switches it on once** (Customers → Bluemins Connect polls → Weekly polls → Switch on). *Why off at first:* shops
  get a notification, so it starts only when the owner says so.
- **Every Monday at 10 am** the next question opens, with the usual "New poll" push; it closes when Sunday ends. *Why:* the
  points rule counts one poll per Monday–Sunday week, and two weekly polls are never open together.
- **No new timed job:** the existing 5-minute push job opens it (10 am to 8 pm, if the job was late). Never twice a week.
- **Skip** a question / **Use** it again. A week in which the owner opens a poll of their own gets no weekly one.
- **Answers:** the polls list says "Most said: 1 litre (6 of 9)"; a weekly poll's page says why we ask.
- Points start on 1 Jan 2027, so polls before that earn none (the push then just says "New poll").
- Question 15 doesn't say how many bottles are in a box: that differs per product.

## Answers and feedback

Each month (or whenever the owner asks) Claude reads the poll results read-only and writes a short report: what shops
said, which places differ, answers that don't match their orders, and the shops to call. Nothing is sent to shops.
