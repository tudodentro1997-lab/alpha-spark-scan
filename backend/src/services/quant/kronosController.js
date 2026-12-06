export function createKronosController({ jobs, enabled, adminCheck, normalizeSymbol = value => value }) {
  const headers = res => res.setHeader('Cache-Control', 'private, no-store');
  return {
    create(req, res) {
      headers(res);
      if (!req.user?.uid) return res.status(401).json({ success: false, error: 'AUTH_REQUIRED' });
      if (!enabled()) return res.status(503).json({ success: false, error: 'KRONOS_DISABLED' });
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => !['symbol','market','exchange','timeframe','viewContextId'].includes(k))) return res.status(400).json({ success: false, error: 'INVALID_REQUEST' });
      if (body.market === 'futures' && !adminCheck(req.user)) return res.status(403).json({ success: false, error: 'FUTURES_ADMIN_REQUIRED' });
      try {
        if (typeof body.symbol !== 'string' || !/^[A-Z0-9][A-Z0-9/_.:-]{1,39}$/.test(body.symbol)) throw new Error('INVALID_REQUEST');
        if ('viewContextId' in body && (typeof body.viewContextId !== 'string' || !/^[a-f0-9]{32}$/.test(body.viewContextId))) throw new Error('INVALID_REQUEST');
        const hasSettlement = body.symbol.includes(':');
        if (hasSettlement && (body.market !== 'futures' || !/^[A-Z0-9_.-]+\/[A-Z0-9_.-]+:[A-Z0-9_.-]+$/.test(body.symbol))) throw new Error('INVALID_REQUEST');
        const symbol = hasSettlement ? body.symbol : normalizeSymbol(body.symbol, body.market);
        return res.status(202).json({ success: true, data: jobs.enqueue(req.user.uid, { ...body, symbol }) });
      }
      catch (error) { return res.status(error.message === 'QUEUE_FULL' ? 429 : 400).json({ success: false, error: error.message === 'QUEUE_FULL' ? 'QUEUE_FULL' : 'INVALID_REQUEST' }); }
    },
    get(req, res) {
      headers(res);
      if (!req.user?.uid) return res.status(401).json({ success: false, error: 'AUTH_REQUIRED' });
      const id = req.params.id;
      if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return res.status(404).json({ success: false, error: 'JOB_NOT_FOUND' });
      const job = jobs.get(req.user.uid, id);
      if (!job) return res.status(404).json({ success: false, error: 'JOB_NOT_FOUND' });
      return res.json({ success: true, data: job });
    }
  };
}
