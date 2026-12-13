import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import crypto from 'crypto';
import { parseDocxBuffer } from './parseDocx.js';

const app = express();
const port = Number(process.env.PORT) || 8787;

const corsOrigins = process.env.KHUNCHA_CORS_ORIGINS?.trim();
const corsOptions =
  !corsOrigins || corsOrigins === '*'
    ? { origin: true as const }
    : { origin: corsOrigins.split(',').map((s) => s.trim()).filter(Boolean) };

app.use(cors(corsOptions));
app.use(express.json({ limit: '2mb' }));

// In-memory API keys: hash -> { label, createdAt }
const apiKeys = new Map<string, { label: string; createdAt: string }>();

function hashKey(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function generateKey(): string {
  return `kca_${crypto.randomBytes(24).toString('hex')}`;
}

function extractBearer(req: express.Request): string | null {
  const h = req.headers.authorization;
  if (h && h.toLowerCase().startsWith('bearer ')) return h.slice(7).trim();
  const x = req.headers['x-api-key'];
  if (typeof x === 'string' && x.trim()) return x.trim();
  return null;
}

function requireApiKey(req: express.Request, res: express.Response, next: express.NextFunction) {
  const required = process.env.KHUNCHA_API_KEY?.trim();
  const adminOk = () => {
    const secret = process.env.KHUNCHA_ADMIN_SECRET?.trim();
    if (!secret) return false;
    const got = req.headers['x-admin-secret'];
    return typeof got === 'string' && got === secret;
  };

  // If no global key set and no admin secret, allow (dev)
  if (!required && !adminOk() && apiKeys.size === 0) {
    return next();
  }

  const token = extractBearer(req);
  if (!token) {
    return res.status(401).json({ error: 'Missing API key. Use Authorization: Bearer <key> or X-API-Key.' });
  }

  if (required && token === required) return next();
  if (apiKeys.has(hashKey(token))) return next();
  if (adminOk() && token.startsWith('kca_')) {
    // allow if somehow presented but not in map? no
  }

  return res.status(403).json({ error: 'Invalid API key.' });
}

app.get('/v1/health', (_req, res) => {
  res.json({ ok: true, service: 'khuncha-word-api' });
});

// Simple admin: create keys (stored in memory). For production use a database.
app.post('/v1/admin/keys', (req, res) => {
  const secret = process.env.KHUNCHA_ADMIN_SECRET?.trim();
  if (!secret) {
    return res.status(503).json({ error: 'Set KHUNCHA_ADMIN_SECRET in env to use key management.' });
  }
  const got = req.headers['x-admin-secret'];
  if (got !== secret) {
    return res.status(403).json({ error: 'Invalid X-Admin-Secret.' });
  }
  const label = typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 120) : 'default';
  const raw = generateKey();
  apiKeys.set(hashKey(raw), { label, createdAt: new Date().toISOString() });
  res.status(201).json({
    key: raw,
    label,
    note: 'Save this key now. It is not stored in plaintext and cannot be shown again.',
  });
});

app.get('/v1/admin/keys', (req, res) => {
  const secret = process.env.KHUNCHA_ADMIN_SECRET?.trim();
  if (!secret) return res.status(503).json({ error: 'Set KHUNCHA_ADMIN_SECRET in env.' });
  const got = req.headers['x-admin-secret'];
  if (got !== secret) return res.status(403).json({ error: 'Invalid X-Admin-Secret.' });
  const list = [...apiKeys.entries()].map(([h, v]) => ({
    id: h.slice(0, 12) + '…',
    label: v.label,
    createdAt: v.createdAt,
  }));
  res.json({ keys: list });
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

app.post('/v1/parse', requireApiKey, upload.single('file'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'Missing file field "file" (.docx).' });
    }
    const name = (file.originalname || '').toLowerCase();
    if (!name.endsWith('.docx')) {
      return res.status(400).json({ error: 'Only .docx is supported. Convert .doc to .docx first.' });
    }
    const parsed = await parseDocxBuffer(file.buffer, file.originalname || 'upload.docx');
    res.json(parsed);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to parse document.' });
  }
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.listen(port, () => {
  console.log(`KHUNCHA Word API listening on http://localhost:${port}`);
});
