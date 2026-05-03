# Glucose Log

Personal blood sugar tracker. Frontend-only React app. Deploys to Vercel. Syncs across devices via JSONBin.io.

Open the URL on any device, log a reading, close. Open later from any other device, see all readings.

## Stack

- Vite + React 18
- Tailwind CSS
- Recharts
- JSONBin.io for cloud sync
- localStorage for offline cache

## One-time JSONBin setup

1. Sign up at jsonbin.io.
2. Create a new private bin with this content:

```json
{ "readings": [], "targetMin": 70, "targetMax": 140 }
```

3. Copy the Bin ID from the bin's URL.
4. API Keys -> Access Keys -> create one with Read + Update scoped to that bin. Copy the key.

Use an Access Key, not the X-Master-Key. The Master Key gives access to your entire JSONBin account, the Access Key only to one bin.

## Local development

```powershell
npm install
copy .env.example .env.local
# edit .env.local and paste your Bin ID and key
npm run dev
```

If you skip the env file the app still runs but in local-only mode (no sync).

## Deploy to Vercel

```powershell
npm install -g vercel
vercel
```

Or push to GitHub and import on vercel.com.

In the Vercel project Settings -> Environment Variables, add:

- `VITE_JSONBIN_BIN_ID`
- `VITE_JSONBIN_API_KEY`

Apply to all environments (Production, Preview, Development). Redeploy after adding.

## Data shape

```json
{
  "readings": [
    {
      "id": "uuid",
      "value": 112,
      "takenAt": "2026-05-02T08:30:00.000Z",
      "context": "fasting",
      "food": "",
      "notes": ""
    }
  ],
  "targetMin": 70,
  "targetMax": 140
}
```

## Sync behavior

- Pulls fresh data on every page load.
- Saves are debounced 800ms then pushed to JSONBin.
- If the network is down the app keeps working from the local cache and pushes on the next save.
- Last write wins. For a single user on a few devices this is rarely an issue.

## Security note

Vite inlines `VITE_*` env vars into the JS bundle at build time. The Access Key ships to every browser and is visible in DevTools. Anyone who finds the deployed URL can read and write your bin.

For a personal glucose log this is acceptable. If you want the key fully hidden, switch to a Vercel serverless function as a proxy. The current setup keeps the key out of git but not out of the browser.
