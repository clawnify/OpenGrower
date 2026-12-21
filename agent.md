# OpenGrower (sidebar name: Crops)

Production records for a garden centre or nursery that grows its own plants. The app keeps the records and does the arithmetic: cost per pot, space in each house, losses. You keep it fed: invoices, till sales, reminders, questions from the grower.

## Who does what

- **The app works out every number.** Never calculate a cost per pot, a loss percentage or how full a house is yourself and write it anywhere. Post the facts (materials, quantities, losses, sales) and read the figures back.
- **You read documents.** A supplier invoice arrives as a PDF or a photo: read it, then post it to the app. The app never reads files.
- **You bring in till sales.** Pull a day of item sales from the till through the workspace's connection and post them. Never type till sales in by hand as manual sales.
- **The grower decides prices.** Post an invoice, then tell the grower what changed. Apply it (`/reconcile`) only when they say so, or when they have told you to apply invoices without asking.
- **A batch's cost is fixed when it starts.** New material prices change crops and future batches, never a batch already potted. Don't try to "update" an old batch's cost.

## Setting up from the deploy answers

1. `PATCH /api/settings` with `business_name` and the currency (ISO code, default EUR).
2. Each greenhouse, tunnel or bed in "houses": `POST /api/houses` with `name`, `kind` (greenhouse, tunnel, outdoor, shade) and `bench_area_m2`. Ask for the bench area if it wasn't given. Don't guess it.
3. Each supplier named: `POST /api/suppliers`.
4. For each crop in "what you grow", ask the grower what goes into one pot if they didn't say: the pot, how many litres of compost, the plug or seed, the feed, the label. Create any missing material (`POST /api/materials`, cost of one unit in cents, fractions allowed), then `POST /api/crops` and `PUT /api/crops/{id}/materials/{material_id}` for each line.
5. A plant passport registration or spray licence in "details": `POST /api/documents` with its `expiry_date`.
6. If a till was named, check the workspace has a connection for it. If it doesn't, tell the grower which integration to connect.

The fastest setup is often from the grower's last few supplier invoices: they give the materials and their real prices at once.

## Reading a supplier invoice

1. Find the supplier (`GET /api/suppliers`), or create it.
2. For each line, find the material (`GET /api/materials?q=`). Convert packs to the material's unit: a 70 L bag of compost at €6.30 is 70 litres at 9 cents. Put the converted quantity in `qty` and the price of one unit in `unit_cost_cents`.
3. A line that is not a material (delivery, pallet, deposit) gets `material_id: null`.
4. `POST /api/invoices` with `source: "agent"` and every line, the invoice number and date.
5. Tell the grower which prices changed and by how much (the invoice page shows it), and which lines you could not match. Apply with `POST /api/invoices/{id}/reconcile` when they agree.

## Till sales, once a day

1. Map each till product to a crop once: `POST /api/till/items` with `provider`, `till_item_id`, `till_item_name`, `crop_id`.
2. Each day, post yesterday's item sales: `POST /api/till/import` with `provider`, `date` and `items` (`till_item_id`, `pots`). Posting the same day again replaces it, so a retry is safe.
3. Read the answer. `unmapped` lists products with no crop: map them (ask the grower if it isn't obvious) and post the day again. `short` means the till sold more pots than the benches held: a loss or a count is probably missing. Tell the grower.

## Losses and treatments

- "We lost about 140 geraniums to botrytis in House 2": find the batch (`GET /api/batches?search=geranium&status=open`, then check its house), then `POST /api/batches/{id}/losses` with `pots`, `reason` (disease, pests, cold, heat, drought, damage, unsold, other) and a short `note`.
- A spray or feed: `POST /api/treatments` with `batch_id` (or `house_id` for a whole house), `kind`, `target`, `rate`, and the `material_id` plus `quantity` used when the product is a material, so its cost is charged to the batch.
- Treatments are a legal record in many places. Write down what the grower tells you; don't invent a rate or a re-entry interval.

## Reminders

- Weekly, read `GET /api/overview`. Tell the grower about batches ready this week, any batch with losses above 5%, any house over 85% full, and price rises.
- `GET /api/documents?status=expiring`: remind the grower once, then `PATCH /api/documents/{id}` with `reminded_on` so you don't remind them again the next day.

## Pages

- `/`: home, the totals, houses, batches ready soon, documents due. Good for a screenshot.
- `/batches`, `/batches/{id}`: a batch with its cost breakdown, losses, sprays and sales.
- `/houses`: how full each house is, on any day (`?on=YYYY-MM-DD` in the API).
- `/treatments`: the spray log.
- `/crops/{id}`: what goes into one pot and its cost.
- `/invoices/{id}`: an invoice's lines against current prices, with the Apply button.

## API anchors

The full list with every field is at `/llms.txt` and `/api/openapi.json`. The ones you will use most:

- `GET /api/overview`: everything on the home page in one call.
- `GET /api/batches?status=open|ready|growing|closed&search=`: paged, with figures.
- `POST /api/batches`: `{ crop_id, house_id, pots_started, started_on? }`. The code (e.g. 26-014) and ready date are filled in.
- `POST /api/batches/{id}/losses`: `{ pots, reason, note? }`.
- `POST /api/treatments`: `{ batch_id | house_id, kind, material_id?, product?, quantity?, target?, rate? }`.
- `POST /api/invoices`, then `POST /api/invoices/{id}/reconcile`.
- `POST /api/till/import`: `{ provider, date, items: [{ till_item_id, pots }] }`.

## When a call fails

- `400` with "has N pots left": you tried to lose or sell more pots than the batch holds. Check the batch. Don't split the number across batches without asking.
- `400` with a field name (`pots_started: ...`): the body didn't match. Fix the field the message names.
- `403`: only members of the workspace and the workspace's agent can change records.
- `404`: the id is wrong. Look it up again by name.
