<picture>
  <source media="(prefers-color-scheme: dark)" srcset="readme-banner-dark.png" />
  <img src="readme-banner.png" alt="OpenGrower batch page: pots left, losses, bench space and what one pot cost, from materials, overhead and treatments, spread over the pots that did not die" width="100%" />
</picture>

# OpenGrower

Open-source production software for garden centres and nurseries that grow their own plants: batches in each greenhouse, the space they take, the spray log, losses, and what each pot really cost, worked out from your own supplier invoices.

[![Deploy with Clawnify](https://app.clawnify.com/deploy-button.svg)](https://app.clawnify.com/deploy?repo=clawnify/OpenGrower)

## See it in action

Conceptual UI illustrations of the app's main capabilities, with fictional example data. Open an image to see the details.

| Prices from your invoices | Losses show in the cost |
| --- | --- |
| [![Supplier invoice lines matched to materials, each price against the last one paid, with Apply prices being clicked](previews/invoice-prices.png)](previews/invoice-prices.png) | [![Record a loss form with 140 pots lost to disease, and the batch cost per surviving pot behind it](previews/losses.png)](previews/losses.png) |
| **Space in every house** | **A spray log you can show** |
| [![Greenhouse card at 59% full with its two batches and their bench space](previews/houses.png)](previews/houses.png) | [![Spray and feed log with product, batch or house, target, rate, re-entry and cost, and a plant passport registration due](previews/spray-log.png)](previews/spray-log.png) |

## What it does

- **Cost per pot from real invoices.** A crop is the list of what goes into one pot: the pot, litres of compost, the plug, feed, a label, plus an overhead per pot. Its cost comes from the last price you paid for each material. A geranium in a 12 cm pot: 34c of materials and 7c of overhead, so €0.41.
- **Prices that follow your invoices.** Post a supplier invoice, match its lines to materials, and apply it. The page shows each price against the current one (compost up 8%), and applying it reprices your crops and every batch you start from then on. Batches already potted keep the cost they started with. An older invoice never overrides a newer price, and applying the same invoice twice changes nothing.
- **Batches and greenhouse space.** Start a batch of a crop in a house; it gets a code (26-014) and a ready date from the crop's weeks. Each house shows how full it is on any day, from the pots on its benches and how many fit in a square metre. 2,000 geraniums at 40 pots a m² fill 50 of House 2's 160 m².
- **Losses with a reason.** Record pots lost to disease, pests, cold, drought or not selling. A batch's cost is spread over the pots that did not die, so 140 pots lost to botrytis turn €0.41 into about €0.44 and you can see it.
- **The spray and feed log.** What was applied, to which batch or whole house, against what, at what rate, with the re-entry interval and who applied it. A product that is one of your materials is charged to the batch.
- **Sales from the till.** Map each till product to a crop once, and a day's sales come off the oldest batches first. Posting the same day again replaces it, and the answer lists products with no crop and days when the till sold more than the benches held.
- **Documents that lapse.** Plant passport registration, spray licences, certificates and insurance, with their expiry dates and a warning 30 days before.

## The agent's part

On Clawnify the app comes with instructions for the workspace's agent ([agent.md](agent.md)). The app keeps the records and does the arithmetic; the agent:

- reads supplier invoices from a PDF or a photo, converts packs to units (a 70 L bag at €6.30 is 9c a litre) and posts them for you to apply,
- brings yesterday's till sales in through your till's connection,
- records "we lost about 140 geraniums to botrytis in House 2" from a message,
- reminds you once before a plant passport registration or licence lapses.

## Develop

```bash
pnpm install
pnpm dev     # creates the local database and starts the app
pnpm seed    # optional: fictional demo data (Hillside Plants)
```

Open `http://localhost:5173`. The API is at `/api`, described at `/api/openapi.json` and `/llms.txt`.

```bash
pnpm typecheck
pnpm test
pnpm build
```

## Architecture

- **Frontend:** React 19, TypeScript, Tailwind CSS v4
- **Backend:** Hono OpenAPI server with Zod validation
- **Storage:** SQLite. Money is kept in cents; a material's unit cost keeps fractions of a cent.

## Not in this version

An order book for trade customers, climate control for the greenhouses, and till integrations beyond importing a day's item sales.

<!-- clawnify:access:start -->
## Sign-in and access

On [Clawnify](https://clawnify.com), sign-in, access and roles are run by the platform, not written into this app: they are the code where one mistake exposes your data.

- **One sign-in for every app.** Your team signs in to Clawnify once. This app has no login page, password reset or user table of its own.
- **Private by default.** Only your workspace's members and agents can open it. Every other request is refused before it reaches the app's code. Owners can require two-factor sign-in.
- **People and roles.** Each request carries the verified person (`user(c)` from `@clawnify/app`), and `members(env)` (0.4.20 and later) lists the workspace with names, photos and roles. `hasRole(c, "admin")` keeps an action to admins on Team plans and above.
- **Public only where declared.** As shipped, every path is private. To open one to anyone, such as a form or a webhook, list it under `api.public_routes` in `clawnify.json`.

Running this app outside Clawnify? There is no sign-in in the code, so put your own in front of it. [How access works](https://docs.clawnify.com/concepts/apps/#who-can-open-your-app)
<!-- clawnify:access:end -->

## License

MIT
