import { useEffect } from 'react';
import { OWNER_CREDITS } from '../shared/ecosystem';

interface BootScreenProps {
  operatorName: string;
  assistantName: string;
  onDone: () => void;
}

export function BootScreen({ operatorName, assistantName, onDone }: BootScreenProps) {
  useEffect(() => {
    const timer = setTimeout(onDone, 1100);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <div className="fixed inset-0 z-50 bg-[#060908] text-[#ECFDF5] flex flex-col items-center justify-center p-6">
      <div className="max-w-md w-full text-center space-y-6">
        <img
          src={OWNER_CREDITS.assets.logoPath}
          alt="SPPyntex official logo"
          className="h-20 w-20 mx-auto rounded-2xl object-cover border border-emerald-500/30"
          referrerPolicy="no-referrer"
        />
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
            SPPY-OS
          </h1>
          <p className="text-sm text-emerald-400 font-mono">
            Preparing {assistantName} for {operatorName}
          </p>
        </div>
        <div className="w-48 h-1 bg-[#0E1412] rounded-full mx-auto overflow-hidden border border-emerald-500/15">
          <div className="h-full w-full bg-emerald-400 origin-left animate-[pulse_1s_ease-in-out_infinite]" />
        </div>
        <p className="text-xs text-slate-500">{OWNER_CREDITS.creditLine}</p>
        <button
          type="button"
          onClick={onDone}
          className="text-xs text-slate-400 hover:text-emerald-300 transition-colors"
        >
          Skip Boot Sequence
        </button>
      </div>
    </div>
  );
}
