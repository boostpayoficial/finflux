import React from 'react';
import { Home, ListOrdered, Mic, Wallet, Sparkles, Shield, Lock } from 'lucide-react';
import { useAI } from '../context/AIContext.jsx';

export default function MobileNavBar({ activeTab, onChangeTab, onOpenVoice, isAdmin }) {
  const { isReady } = useAI();

  const items = [
    { id: 'dashboard', label: 'Início', icon: Home },
    { id: 'transactions', label: 'Extrato', icon: ListOrdered },
    { id: 'voice', label: 'Gravar', icon: Mic, isCenter: true },
    { id: 'income', label: 'Rendas', icon: Wallet },
    isAdmin
      ? { id: 'admin', label: 'Admin', icon: Shield }
      : { id: 'summary', label: 'Resumo IA', icon: Sparkles },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 glass-nav pb-safe">
      <div className="max-w-lg mx-auto grid grid-cols-5 items-end px-2 pt-2 pb-1">
        {items.map((item) => {
          const Icon = item.icon;
          if (item.isCenter) {
            return (
              <div key={item.id} data-tour="nav-voice" className="flex flex-col items-center -mt-6">
                <button
                  onClick={onOpenVoice}
                  aria-label="Registrar gasto ou entrada por áudio"
                  className={`relative w-14 h-14 rounded-2xl flex items-center justify-center shadow-xl transition active:scale-95 ${
                    isReady
                      ? 'bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 shadow-emerald-500/30 ring-4 ring-[#090f1d]'
                      : 'bg-slate-800 text-slate-400 shadow-slate-950/60 ring-4 ring-[#090f1d] border border-slate-700'
                  }`}
                >
                  {isReady ? (
                    <Mic className="w-6 h-6 stroke-[2.2]" />
                  ) : (
                    <Lock className="w-5 h-5" />
                  )}
                  {!isReady && (
                    <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-400 animate-pulse ring-2 ring-[#090f1d]" />
                  )}
                </button>
                <span className={`text-[10px] mt-1 font-medium ${isReady ? 'text-emerald-300' : 'text-slate-500'}`}>
                  {isReady ? 'Gravar' : 'Preparando'}
                </span>
              </div>
            );
          }

          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              data-tour={`nav-${item.id}`}
              onClick={() => onChangeTab(item.id)}
              className={`flex flex-col items-center justify-center py-1 rounded-xl transition active:scale-95 ${
                isActive ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.4]' : 'stroke-[1.8]'}`} />
              <span className={`text-[10px] mt-1 ${isActive ? 'font-semibold' : 'font-medium'}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
