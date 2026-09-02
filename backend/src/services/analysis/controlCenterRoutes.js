import express from 'express';
import { nexusControlCenterService } from '../services/nexusControlCenterService.js';

const router = express.Router();

router.get('/dashboard', async (req, res) => {
    try {
        const data = await nexusControlCenterService.getDashboardState();
        res.json({ success: true, data });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Falha ao carregar Nexus Control Center', details: error.message });
    }
});

export default router;