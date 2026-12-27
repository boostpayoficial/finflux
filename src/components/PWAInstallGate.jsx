import React, { useEffect, useState } from 'react';
import { Download, Share, PlusSquare, MoreVertical, Smartphone, CheckCircle2, ShieldCheck } from 'lucide-react';

function detectStandalone() {
  if (typeof window === 'undefined') return true;
  if (window.navigator.standalone === true) return true;
  if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
  if (window.matchMedia?.('(display-mode: fullscreen)').matches) return true;
  if (document.referrer?.includes('android-app://')) return true;
  return false;
}

function detectMobilePlatform() {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

/**
 * Mandatory PWA installation gate for mobile devices (Android & iOS).
 * Desktop browsers pass straight through to login; mobile browsers NOT running
 * as an installed standalone PWA see this install screen instead of LoginScreen.
 */
export default function PWAInstallGate({ children }) {
  const [isStandalone, setIsStandalone] = useState(detectStandalone);
  const [platform] = useState(detectMobilePlatform);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.('(display-mode: standalone)');
    const handleChange = () => setIsStandalone(detectStandalone());
    mq?.addEventListener?.('change', handleChange);

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      mq?.removeEventListener?.('change', handleChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  // Allow desktop browsers and already-installed PWAs straight to login
  if (platform === 'desktop' || isStandalone) {
    return children;
  }

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
      }
    } catch {}
    finally {
      setInstalling(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col justify-between bg-[#090f1d] relative overflow-hidden px-5 pt-safe pb-safe">
      <div
        className="pointer-events-none fixed -top-32 -right-32 w-80 h-80 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(16,185,129,0.18) 0%, transparent 70%)' }}
      />
      <div
        className="pointer-events-none fixed -bottom-32 -left-32 w-80 h-80 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(20,184,166,0.12) 0%, transparent 70%)' }}
      />

      <div className="flex-1 flex flex-col items-center justify-center w-full max-w-sm mx-auto py-8 relative z-10">
        {/* App Logo */}
        <div className="flex flex-col items-center mb-6 animate-fade-in-up">
          <div className="w-20 h-20 rounded-3xl overflow-hidden shadow-2xl shadow-emerald-950/60 ring-1 ring-emerald-500/30 mb-4 bg-[#0b1120]">
            <img src="/logo.webp" alt="FinFlux" className="w-full h-full object-cover" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Instale o FinFlux</h1>
          <p className="text-xs text-slate-400 mt-1.5 text-center leading-relaxed max-w-[280px]">
            Para acessar sua conta no celular, instale o aplicativo na tela inicial. É rápido, leve e gratuito.
          </p>
        </div>

        {/* Mandatory Install Card */}
        <div className="w-full glass-card rounded-3xl p-5 shadow-2xl space-y-4 animate-fade-in-up">
          <div className="flex items-center gap-2 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs text-emerald-300 font-medium">
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>Instalação obrigatória para fazer login</span>
          </div>

          {/* Android flow */}
          {platform === 'android' && (
            <div className="space-y-3.5">
              {deferredPrompt ? (
                <button
                  onClick={handleInstallClick}
                  disabled={installing}
                  className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-60 text-slate-950 font-bold rounded-2xl py-3.5 text-sm shadow-lg shadow-emerald-950/50 transition active:scale-[0.98]"
                >
                  <Download className="w-4 h-4" />
                  {installing ? 'Instalando...' : 'Instalar aplicativo agora'}
                </button>
              ) : (
                <div className="space-y-3 text-xs text-slate-200">
                  <p className="font-semibold text-white">Como instalar no Android:</p>
                  <div className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-300 font-bold flex items-center justify-center shrink-0 text-[11px]">
                      1
                    </span>
                    <p className="leading-relaxed">
                      Toque no menu{' '}
                      <span className="inline-flex items-center gap-0.5 rounded bg-slate-800 px-1.5 py-0.5 text-white font-semibold">
                        <MoreVertical className="w-3 h-3" /> 3 pontos
                      </span>{' '}
                      no canto superior do navegador.
                    </p>
                  </div>
                  <div className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-300 font-bold flex items-center justify-center shrink-0 text-[11px]">
                      2
                    </span>
                    <p className="leading-relaxed">
                      Escolha <strong className="text-white">&ldquo;Instalar app&rdquo;</strong> ou{' '}
                      <strong className="text-white">&ldquo;Adicionar à tela inicial&rdquo;</strong>.
                    </p>
                  </div>
                  <div className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-300 font-bold flex items-center justify-center shrink-0 text-[11px]">
                      3
                    </span>
                    <p className="leading-relaxed">
                      Abra o <strong className="text-emerald-300">FinFlux</strong> pelo ícone criado na tela inicial para entrar.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* iOS flow */}
          {platform === 'ios' && (
            <div className="space-y-3 text-xs text-slate-200">
              <p className="font-semibold text-white">Como instalar no iPhone / iPad:</p>
              <div className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-300 font-bold flex items-center justify-center shrink-0 text-[11px]">
                  1
                </span>
                <p className="leading-relaxed">
                  Abra este link no <strong className="text-white">Safari</strong> e toque em{' '}
                  <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-white font-semibold">
                    <Share className="w-3 h-3 text-cyan-300" /> Compartilhar
                  </span>.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-300 font-bold flex items-center justify-center shrink-0 text-[11px]">
                  2
                </span>
                <p className="leading-relaxed">
                  Role para baixo e toque em{' '}
                  <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-white font-semibold">
                    <PlusSquare className="w-3 h-3 text-emerald-300" /> Adicionar à Tela de Início
                  </span>.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-300 font-bold flex items-center justify-center shrink-0 text-[11px]">
                  3
                </span>
                <p className="leading-relaxed">
                  Confirme em <strong className="text-white">&ldquo;Adicionar&rdquo;</strong> e abra o{' '}
                  <strong className="text-emerald-300">FinFlux</strong> pelo ícone na sua tela inicial para liberar o login.
                </p>
              </div>
            </div>
          )}

          {/* Quick benefits */}
          <div className="pt-3 border-t border-slate-800/80 space-y-1.5 text-[11px] text-slate-400">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Acesso em tela cheia como app nativo</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Registre gastos por áudio em segundos</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Sem ocupar espaço como apps de loja</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-6">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500/80" />
          <span>Após instalar, abra pelo ícone do app para fazer login</span>
        </div>
      </div>
    </div>
  );
}
