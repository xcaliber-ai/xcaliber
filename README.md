# XCALIBER
AI decision support for founders and small teams.

## Files
- `index.html` — the whole website (host on GitHub Pages)
- `worker.js` — backend (Cloudflare Worker) that keeps your API key private and enforces limits

## Deploy the backend (free tier)
1. Create a free Cloudflare account → Workers & Pages → Create Worker → paste `worker.js` → Deploy.
2. Settings → Variables and Secrets:
   - Secret `ANTHROPIC_API_KEY` = your Anthropic API key
   - Secret `PAID_CODES` = comma-separated access codes for paying customers (e.g. `abc123,xyz789`)
   - Variable `ALLOWED_ORIGIN` = `https://xcaliber-ai.github.io`
3. (Recommended) Create a KV namespace, bind it to the worker as `LIMITS` — this enforces the 3-free-per-day limit per IP.
4. Copy the worker URL and paste it into `API_URL` near the top of the script in `index.html`, then commit.

Until `API_URL` is set, the site falls back to "bring your own Anthropic key" in Settings.

## Selling plans for now
Customers email you; after payment you give them an access code from `PAID_CODES`. Online checkout (e.g. Razorpay) is the next step.

## Notes
- Free users always get the Lite model; paid codes unlock the tier chosen on the site.
- Set a monthly spend limit in your Anthropic console so costs stay capped.
- Output is AI-generated; the site includes disclaimers — keep them.
