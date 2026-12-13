# KHUNCHA Word API (separate service)

- `POST /v1/parse` — multipart `file` (.docx). Returns `{ title, questions, warnings }`.
- Auth (optional): set `KHUNCHA_API_KEY` and send `Authorization: Bearer <key>` or `X-API-Key: <key>`.
- Admin keys (simple): set `KHUNCHA_ADMIN_SECRET`, then `POST /v1/admin/keys` with header `X-Admin-Secret`, body `{ "label": "test-site" }` returns a one-time key (stored in memory only — restart clears). For production add a DB.

## Run

```bash
npm install
cp .env.example .env
npm run dev
```

## Deploy (Vercel)

Use Node serverless or a separate Node host; this repo is a small Express app (easy on Railway/Render/Fly or a Node Vercel setup). Configure env vars in your host.
