import React, { useEffect, useState } from 'react';
import { Bell, Volume2, VolumeX, XCircle } from 'lucide-react';
import { TradeSignal } from '../engines/SignalEngine';

export const useAlertSound = () => {
  const playSound = React.useCallback(() => {
    // Basic beep sound using AudioContext
    try {
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      
      osc.connect(gain);
      gain.connect(ctx.destination);
      
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime); // A5
      
      gain.gain.setValueAtTime(0.5, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
      
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.3);
    } catch (e) {
      console.warn("Audio not supported or permitted", e);
    }
  }, []);

  return { playSound };
};

interface AlertToastProps {
  notifications: string[];
  soundEnabled: boolean;
  onToggleSound: () => void;
  onClear: (index: number) => void;
}

export const AlertToast: React.FC<AlertToastProps> = ({ notifications, soundEnabled, onToggleSound, onClear }) => {
  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 w-80">
      <div className="flex justify-end mb-2">
        <button 
          onClick={onToggleSound}
          className="bg-gray-800 text-white p-2 rounded-full hover:bg-gray-700 transition"
          title={soundEnabled ? "Disable Sound" : "Enable Sound"}
        >
          {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
        </button>
      </div>

      {notifications.map((msg, idx) => (
        <div 
          key={idx} 
          className="bg-gray-800 border-l-4 border-emerald-500 text-white p-4 rounded shadow-lg flex justify-between items-start slide-in"
        >
          <div className="flex items-center gap-3">
            <Bell className="text-emerald-500" size={20} />
            <p className="text-sm font-medium">{msg}</p>
          </div>
          <button onClick={() => onClear(idx)} className="text-gray-400 hover:text-white">
            <XCircle size={16} />
          </button>
        </div>
      ))}
    </div>
  );
};
