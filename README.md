# Bangkok Rent Now LINE bot

LINE Official Account desk for Bangkok Rent Now. It answers in Burmese, English, or Thai, shows only posted available rooms, and keeps owner contacts off the customer chat.

## Run

```bash
npm install
npm test
npm run dev
```

Open the desk at `http://localhost:3000`. The live webhook is `http://localhost:3000/api/webhook/line` (use the HTTPS URL once the app is published).

`npm start` serves the compiled app after `npm run build`.

## Secrets

| Name | Purpose |
| --- | --- |
| `LINE_CHANNEL_SECRET` | Verifies `X-Line-Signature` |
| `LINE_CHANNEL_ACCESS_TOKEN` | Reply, push, and rich menu |
| `ADMIN_TOKEN` | Locks the desk. Leave empty only on your own machine. |
| `GOOGLE_SHEETS_API_KEY` or `GOOGLE_SERVICE_ACCOUNT_JSON` | Live sheet. ID defaults to the Bangkok Rent Now Listing sheet, tab `Sheet1`. |
| `OPENAI_API_KEY` or `XAI_API_KEY` | AI answers. Optional `AI_MODEL` and `AI_PROVIDER=xai`. |
| `CEO_BOT_WEBHOOK_URL` and `CEO_BOT_WEBHOOK_SECRET` | When an AI answer is not fully certain, the desk records **CEO Bot Confirm** and POSTs the question to this webhook. |
| `PUBLIC_BASE_URL` | HTTPS origin used for Flex images. |
| `ALLOW_SAMPLE_ON_LINE` | Set to `true` only if a staging webhook should quote the built-in sample rooms. |

The sample list is for the desk simulator. Until a sheet is connected, the live LINE webhook will not invent prices or rooms.

The live sheet is read from the public CSV when no Google API key is set. A row is shown when it is `Available` and `My Post Link` is filled. Add an optional `Posted Date` column (`YYYY-MM-DD`) to also hide posts older than 30 days — or 60 days when the price is above ฿30,000.

## LINE setup

1. Paste the webhook URL from the Setup tab into the Messaging API channel.
2. Turn Use webhook on and verify.
3. Turn off LINE's default auto-reply.
4. Install the 6-button rich menu from the desk.

Customer buttons: Find a Room, Book a Viewing, Contact Agent, TM30, Repairs, Lease & Move-out. Typing `Language` switches language.

Team alerts stay on the Requests tab. Open viewings have **Confirm**, **Other time**, and **Not available**. **Pause 12h** is on each request and on the customer list. Room requests, TM30, Repairs, Lease, and Move-out use the same filters.

Tenant groups understand `#room`, `#rent amount|due|pay|start|end|name|lang`, `#bank`, `#qr`, `#tenant`, `#owner`, and slip replies `✅ Paid` / `❌ Not a slip`. A pending slip can also be marked **Paid** or **Not a slip** from the desk.
