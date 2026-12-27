import React, { useEffect, useState, useCallback } from 'react';
import { ArrowRight, ArrowLeft, X, Sparkles } from 'lucide-react';

const TOUR_STEPS = [
  {
    selector: '[data-tour="balance-card"]',
    title: 'Saldo e Ofensiva do Mês',
    description:
      'Acompanhe em tempo real suas entradas, gastos, percentual comprometido da renda e sua ofensiva de dias registrando.',
  },
  {
    selector: '[data-tour="quick-actions"]',
    title: 'Atalhos Rápidos',
    description:
      'Registre gastos por áudio, lance manualmente uma despesa ou rendimento, ou gere relatórios inteligentes do período.',
  },
  {
    selector: '[data-tour="nav-voice"]',
    title: 'Grave tudo por Áudio!',
    description:
      'Toque aqui e fale naturalmente um ou vários lançamentos juntos (ex: "R$ 45 no mercado, R$ 25 na farmácia e recebi R$ 700").',
  },
  {
    selector: '[data-tour="nav-transactions"]',
    title: 'Extrato e Exportação CSV',
    description:
      'Consulte, busque, filtre, edite ou exporte todo o seu histórico em CSV para Excel ou Google Sheets.',
  },
  {
    selector: '[data-tour="nav-income"]',
    title: 'Rendas e Contas Fixas',
    description:
      'Cadastre salários, lucros e suas contas recorrentes mensais com dia de vencimento para pagar e lançar em 1 toque.',
  },
  {
    selector: '[data-tour="budgets-card"]',
    title: 'Metas por Categoria',
    description:
      'Defina tetos mensais para Mercado, Lazer ou Transporte e receba alertas visuais ao chegar em 80% e 100%.',
  },
  {
    selector: '[data-tour="profile-btn"]',
    title: 'Perfil e Moeda Padrão',
    description:
      'Ajuste seu nome, telefone e escolha sua moeda padrão (R$, $ ou €). Todo o app se adapta automaticamente!',
  },
];

export default function OnboardingTour({ isOpen, onComplete }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState(null);

  const step = TOUR_STEPS[stepIndex];

  const measureTarget = useCallback(() => {
    if (!isOpen || !step) return;
    const el = document.querySelector(step.selector);
    if (!el) {
      setRect(null);
      return;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const update = () => {
      const r = el.getBoundingClientRect();
      const pad = 6;
      setRect({
        top: Math.max(4, r.top - pad),
        left: Math.max(4, r.left - pad),
        width: Math.min(window.innerWidth - 8, r.width + pad * 2),
        height: r.height + pad * 2,
      });
    };
    update();
    const timer = setTimeout(update, 260);
    return () => clearTimeout(timer);
  }, [isOpen, step]);

  useEffect(() => {
    if (!isOpen) {
      setStepIndex(0);
      setRect(null);
      return;
    }
    const cleanup = measureTarget();
    window.addEventListener('resize', measureTarget);
    return () => {
      cleanup?.();
      window.removeEventListener('resize', measureTarget);
    };
  }, [isOpen, measureTarget]);

  if (!isOpen || !step) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  // Position tooltip card cleanly above or below the spotlight depending on available space
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 720;
  const placeAbove = rect ? rect.top > viewportH * 0.52 : false;

  const cardStyle = rect
    ? placeAbove
      ? { bottom: `${Math.max(16, viewportH - rect.top + 14)}px` }
      : { top: `${Math.min(viewportH - 220, rect.top + rect.height + 14)}px` }
    : { top: '50%', transform: 'translateY(-50%)' };

  return (
    <div className="fixed inset-0 z-[90] pointer-events-auto">
      {/* Dark backdrop cutout using box-shadow when target is found */}
      {rect ? (
        <div
          className="fixed rounded-2xl pointer-events-none transition-all duration-300 ring-2 ring-emerald-400"
          style={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
            boxShadow: '0 0 0 9999px rgba(5, 10, 22, 0.78)',
          }}
        />
      ) : (
        <div className="fixed inset-0 bg-[#050a16]/80 pointer-events-none" />
      )}

      {/* Floating Tour Card */}
      <div
        className="fixed left-4 right-4 max-w-sm mx-auto rounded-3xl bg-[#0f172a] border border-emerald-500/40 p-4 shadow-2xl space-y-3 transition-all duration-300"
        style={cardStyle}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/20 flex items-center justify-center text-emerald-300 shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                Passo {stepIndex + 1} de {TOUR_STEPS.length}
              </p>
              <h3 className="text-sm font-bold text-white leading-tight">{step.title}</h3>
            </div>
          </div>
          <button
            onClick={onComplete}
            className="text-slate-400 hover:text-white p-1 rounded-lg"
            aria-label="Pular tutorial"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">{step.description}</p>

        {/* Step dots */}
        <div className="flex items-center gap-1">
          {TOUR_STEPS.map((_, idx) => (
            <span
              key={idx}
              className={`h-1 rounded-full transition-all ${
                idx === stepIndex ? 'w-5 bg-emerald-400' : 'w-1.5 bg-slate-700'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          {isFirst ? (
            <button
              onClick={onComplete}
              className="text-xs text-slate-400 hover:text-slate-200 px-2 py-2"
            >
              Pular
            </button>
          ) : (
            <button
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold px-3 py-2 text-xs transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Anterior
            </button>
          )}

          <button
            onClick={() => (isLast ? onComplete() : setStepIndex((i) => i + 1))}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-bold px-4 py-2 text-xs shadow-lg transition active:scale-95"
          >
            {isLast ? 'Começar a usar!' : 'Próximo'}
            {!isLast && <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
