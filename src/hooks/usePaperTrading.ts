import { useState, useEffect } from 'react';

export interface Position {
  id: string;
  symbol: string;
  type: 'LONG' | 'SHORT';
  entryPrice: number;
  amount: number; // In USDT
  timestamp: number;
  stopLoss?: number;
  takeProfit?: number;
}

export interface TradeHistory {
  id: string;
  symbol: string;
  type: 'LONG' | 'SHORT';
  entryPrice: number;
  exitPrice: number;
  pnl: number;
  pnlPercent: number;
  timestamp: number;
  closedAt: number;
}

export const usePaperTrading = () => {
  const [balance, setBalance] = useState<number>(() => {
    const saved = localStorage.getItem('paper_balance');
    return saved ? parseFloat(saved) : 10000; // Default $10k
  });

  const [positions, setPositions] = useState<Position[]>(() => {
    const saved = localStorage.getItem('paper_positions');
    return saved ? JSON.parse(saved) : [];
  });

  const [history, setHistory] = useState<TradeHistory[]>(() => {
    const saved = localStorage.getItem('paper_history');
    return saved ? JSON.parse(saved) : [];
  });

  // Persist state
  useEffect(() => {
    localStorage.setItem('paper_balance', balance.toString());
    localStorage.setItem('paper_positions', JSON.stringify(positions));
    localStorage.setItem('paper_history', JSON.stringify(history));
  }, [balance, positions, history]);

  const openPosition = (symbol: string, type: 'LONG' | 'SHORT', price: number, amount: number) => {
    if (amount > balance) {
      throw new Error("Saldo insuficiente para abrir esta posição.");
    }

    const newPosition: Position = {
      id: Math.random().toString(36).substring(7),
      symbol,
      type,
      entryPrice: price,
      amount,
      timestamp: Date.now(),
    };

    setBalance(prev => prev - amount);
    setPositions(prev => [...prev, newPosition]);
    return newPosition;
  };

  const closePosition = (id: string, currentPrice: number) => {
    const pos = positions.find(p => p.id === id);
    if (!pos) return;

    let pnl = 0;
    let pnlPercent = 0;

    if (pos.type === 'LONG') {
      pnlPercent = (currentPrice - pos.entryPrice) / pos.entryPrice;
      pnl = pos.amount * pnlPercent;
    } else {
      pnlPercent = (pos.entryPrice - currentPrice) / pos.entryPrice;
      pnl = pos.amount * pnlPercent;
    }

    const totalReturn = pos.amount + pnl;
    
    const tradeResult: TradeHistory = {
      ...pos,
      exitPrice: currentPrice,
      pnl,
      pnlPercent: pnlPercent * 100,
      closedAt: Date.now(),
    };

    setBalance(prev => prev + totalReturn);
    setHistory(prev => [tradeResult, ...prev].slice(0, 50));
    setPositions(prev => prev.filter(p => p.id !== id));
  };

  const resetAccount = () => {
    setBalance(10000);
    setPositions([]);
    setHistory([]);
  };

  return {
    balance,
    positions,
    history,
    openPosition,
    closePosition,
    resetAccount
  };
};
