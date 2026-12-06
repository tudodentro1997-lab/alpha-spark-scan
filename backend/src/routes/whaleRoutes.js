import express from 'express';
import { requireAdmin, requireAuth } from '../middlewares/auth.js';
import { WhaleWallet } from '../models/WhaleWallet.js';
import { WhaleEvent } from '../models/WhaleEvent.js';
import { whaleRadarService } from '../services/WhaleRadarService.js';

const router = express.Router();
const addressPattern = /^0x[a-fA-F0-9]{40}$/;
const cleanWallet = wallet => ({ alias: wallet.alias || 'Whale monitorada', tags: wallet.tags || [], priority: wallet.priority || 0, enabled: wallet.enabled, lastPolledAt: wallet.lastPolledAt, stale: Boolean(wallet.lastError) });
const publicEvent = event => { const { wallet, ...safe } = event; return safe; };
const publicPosition = position => { const { wallet, ...safe } = position; return safe; };

router.use(requireAuth);
router.get('/', async (_req, res) => res.json({ success: true, data: (await WhaleWallet.find({ enabled: true }).sort({ priority: -1 }).lean()).map(cleanWallet) }));
router.get('/positions', async (_req, res) => { const wallets = await WhaleWallet.find({ enabled: true }).lean(); const results = await Promise.all(wallets.map(async wallet => { const positions = await whaleRadarService.getWalletPositions(wallet); return { wallet: cleanWallet(wallet), ...positions, data: positions.data.map(publicPosition) }; })); res.json({ success: true, data: results }); });
router.get('/events', async (req, res) => { const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30)); res.json({ success: true, data: (await WhaleEvent.find({}).sort({ detectedAt: -1 }).limit(limit).lean()).map(publicEvent) }); });
router.get('/events/:symbol', async (req, res) => { const symbol = String(req.params.symbol).toUpperCase().replace(/[^A-Z0-9]/g, ''); res.json({ success: true, data: (await WhaleEvent.find({ symbol }).sort({ detectedAt: -1 }).limit(100).lean()).map(publicEvent) }); });
router.get('/summary/:symbol', async (req, res) => { const symbol = String(req.params.symbol).toUpperCase().replace(/[^A-Z0-9]/g, ''); const events = await WhaleEvent.find({ symbol }).sort({ detectedAt: -1 }).limit(20).lean(); const latest = events[0] || null; res.json({ success: true, data: { symbol, latest: latest ? publicEvent(latest) : null, events: events.map(publicEvent), critical: Boolean(latest && (latest.pressureScore >= 80 || latest.liquidationDistancePct <= 2 || latest.positionValueUsd >= 100_000_000)) } }); });
router.post('/admin/wallets', requireAdmin, async (req, res) => { const address = String(req.body?.address || '').trim().toLowerCase(); if (!addressPattern.test(address)) return res.status(400).json({ success: false, error: 'INVALID_WHALE_WALLET_ADDRESS' }); const wallet = await WhaleWallet.findOneAndUpdate({ address }, { $set: { alias: String(req.body?.alias || '').trim(), enabled: req.body?.enabled !== false, tags: Array.isArray(req.body?.tags) ? req.body.tags.map(tag => String(tag).slice(0, 40)) : [], priority: Number(req.body?.priority) || 0 } }, { upsert: true, new: true, setDefaultsOnInsert: true }); res.status(201).json({ success: true, data: cleanWallet(wallet) }); });
router.patch('/admin/wallets/:address', requireAdmin, async (req, res) => { const address = String(req.params.address || '').toLowerCase(); const wallet = await WhaleWallet.findOneAndUpdate({ address }, { $set: { ...(typeof req.body?.alias === 'string' ? { alias: req.body.alias.trim() } : {}), ...(typeof req.body?.enabled === 'boolean' ? { enabled: req.body.enabled } : {}), ...(Array.isArray(req.body?.tags) ? { tags: req.body.tags.map(tag => String(tag).slice(0, 40)) } : {}), ...(Number.isFinite(Number(req.body?.priority)) ? { priority: Number(req.body.priority) } : {}) } }, { new: true }); if (!wallet) return res.status(404).json({ success: false, error: 'WHALE_WALLET_NOT_FOUND' }); res.json({ success: true, data: cleanWallet(wallet) }); });
router.delete('/admin/wallets/:address', requireAdmin, async (req, res) => { const result = await WhaleWallet.deleteOne({ address: String(req.params.address || '').toLowerCase() }); if (!result.deletedCount) return res.status(404).json({ success: false, error: 'WHALE_WALLET_NOT_FOUND' }); res.json({ success: true }); });

export default router;
