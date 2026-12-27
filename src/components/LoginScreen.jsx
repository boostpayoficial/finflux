import React, { useEffect, useState } from 'react';
import { ArrowRight, ArrowLeft, Lock, Mail, Eye, EyeOff, ShieldCheck, CheckCircle2, AlertCircle, ExternalLink } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function LoginScreen() {
  const { completeLogin, authError } = useAuth();
  const [step, setStep] = useState('email'); // 'email' | 'password' | 'set-password'
  const [email, setEmail] = useState('');
  const [userName, setUserName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(authError || '');
  const [isExpiredError, setIsExpiredError] = useState(Boolean(authError && /expirada|cancelada/i.test(authError)));
  const [checkoutUrl, setCheckoutUrl] = useState('');

  useEffect(() => {
    fetch('/api/config', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) => {
        if (d?.checkoutUrl) setCheckoutUrl(d.checkoutUrl);
      })
      .catch(() => {});
  }, []);

  const handleCheckEmail = async (e) => {
    e.preventDefault();
    setError('');
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) {
      setError('Digite um e-mail válido.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiRequest('/api/auth/check-email', {
        method: 'POST',
        body: JSON.stringify({ email: cleaned }),
      });
      setEmail(data.email);
      setUserName(data.name || '');
      if (data.needsPassword) {
        setStep('set-password');
      } else {
        setStep('password');
      }
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err.message || 'Não foi possível verificar o e-mail.');
      setIsExpiredError(err.status === 403 || /expirada|cancelada/i.test(err.message || ''));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    if (!password) {
      setError('Digite sua senha.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      completeLogin(data.user);
    } catch (err) {
      if (err.data?.needsPassword) {
        setStep('set-password');
      }
      setError(err.message || 'Erro ao entrar.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetPassword = async (e) => {
    e.preventDefault();
    setError('');
    if (password.length < 6) {
      setError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setError('As senhas não coincidem. Confira e digite novamente.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiRequest('/api/auth/set-password', {
        method: 'POST',
        body: JSON.stringify({ email, password, confirmPassword }),
      });
      completeLogin(data.user);
    } catch (err) {
      setError(err.message || 'Não foi possível definir a senha.');
    } finally {
      setSubmitting(false);
    }
  };

  const goBack = () => {
    setStep('email');
    setPassword('');
    setConfirmPassword('');
    setError('');
  };

  return (
    <div className="min-h-screen w-full flex flex-col justify-between bg-[#090f1d] relative overflow-hidden px-5 pt-safe pb-safe">
      {/* Background ambient glows (radial gradients — zero GPU blur cost!) */}
      <div
        className="pointer-events-none fixed -top-32 -right-32 w-80 h-80 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(16,185,129,0.16) 0%, transparent 70%)' }}
      />
      <div
        className="pointer-events-none fixed -bottom-32 -left-32 w-80 h-80 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(20,184,166,0.12) 0%, transparent 70%)' }}
      />

      <div className="flex-1 flex flex-col items-center justify-center w-full max-w-sm mx-auto py-8 relative z-10">
        {/* Logo & Brand */}
        <div className="flex flex-col items-center mb-8 animate-fade-in-up">
          <div className="w-20 h-20 rounded-3xl overflow-hidden shadow-2xl shadow-emerald-950/60 ring-1 ring-emerald-500/30 mb-4 bg-[#0b1120]">
            <img src="/logo.webp" alt="FinFlux" className="w-full h-full object-cover" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">FinFlux</h1>
          <p className="text-sm text-slate-400 mt-1 text-center">
            Suas finanças organizadas automaticamente
          </p>
        </div>

        {/* Auth Card */}
        <div className="w-full glass-card rounded-3xl p-6 shadow-2xl animate-fade-in-up">
          {/* Step indicator */}
          <div className="flex items-center gap-2 mb-6">
            <div className={`h-1.5 flex-1 rounded-full transition-colors ${step === 'email' ? 'bg-emerald-400' : 'bg-emerald-500/50'}`} />
            <div className={`h-1.5 flex-1 rounded-full transition-colors ${step !== 'email' ? 'bg-emerald-400' : 'bg-slate-700'}`} />
          </div>

          {step === 'email' && (
            <form onSubmit={handleCheckEmail} className="space-y-4">
              <div>
                <h2 className="text-lg font-semibold text-white">Acesse sua conta</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Digite o e-mail utilizado na sua assinatura.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  E-mail
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    autoFocus
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="voce@exemplo.com"
                    className="w-full bg-slate-900/80 border border-slate-700/70 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 rounded-2xl pl-10 pr-4 py-3.5 text-sm text-white placeholder-slate-500 outline-none transition"
                  />
                </div>
              </div>

              {error && (
                <div className="space-y-2">
                  <div className="flex items-start gap-2 rounded-2xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                  {isExpiredError && checkoutUrl && (
                    <a
                      href={checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full flex items-center justify-center gap-1.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 text-xs transition"
                    >
                      Renovar meu plano
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-60 text-slate-950 font-semibold rounded-2xl py-3.5 text-sm shadow-lg shadow-emerald-950/50 transition active:scale-[0.98]"
              >
                {submitting ? 'Verificando...' : 'Continuar'}
                {!submitting && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          )}

          {step === 'password' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <button
                type="button"
                onClick={goBack}
                className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-emerald-300 transition mb-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Trocar e-mail
              </button>

              <div>
                <h2 className="text-lg font-semibold text-white">
                  Olá, {userName || 'bem-vindo'}!
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 truncate">{email}</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Senha
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoFocus
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Digite sua senha"
                    className="w-full bg-slate-900/80 border border-slate-700/70 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 rounded-2xl pl-10 pr-11 py-3.5 text-sm text-white placeholder-slate-500 outline-none transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="space-y-2">
                  <div className="flex items-start gap-2 rounded-2xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                  {isExpiredError && checkoutUrl && (
                    <a
                      href={checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full flex items-center justify-center gap-1.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 text-xs transition"
                    >
                      Renovar meu plano
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-60 text-slate-950 font-semibold rounded-2xl py-3.5 text-sm shadow-lg shadow-emerald-950/50 transition active:scale-[0.98]"
              >
                {submitting ? 'Entrando...' : 'Entrar no aplicativo'}
                {!submitting && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          )}

          {step === 'set-password' && (
            <form onSubmit={handleSetPassword} className="space-y-4">
              <button
                type="button"
                onClick={goBack}
                className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-emerald-300 transition mb-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Trocar e-mail
              </button>

              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-3">
                <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  Primeiro acesso identificado
                </div>
                <p className="text-[11px] text-emerald-200/80 mt-1">
                  Olá <strong>{userName}</strong>! Crie sua senha para proteger sua conta ({email}).
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Criar senha (mín. 6 caracteres)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoFocus
                    minLength={6}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Digite sua nova senha"
                    className="w-full bg-slate-900/80 border border-slate-700/70 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 rounded-2xl pl-10 pr-11 py-3.5 text-sm text-white placeholder-slate-500 outline-none transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Confirmar senha
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita sua senha"
                    className="w-full bg-slate-900/80 border border-slate-700/70 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 rounded-2xl pl-10 pr-4 py-3.5 text-sm text-white placeholder-slate-500 outline-none transition"
                  />
                </div>
              </div>

              {error && (
                <div className="space-y-2">
                  <div className="flex items-start gap-2 rounded-2xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                  {isExpiredError && checkoutUrl && (
                    <a
                      href={checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full flex items-center justify-center gap-1.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 text-xs transition"
                    >
                      Renovar meu plano
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-60 text-slate-950 font-semibold rounded-2xl py-3.5 text-sm shadow-lg shadow-emerald-950/50 transition active:scale-[0.98]"
              >
                {submitting ? 'Salvando senha...' : 'Definir senha e entrar'}
                {!submitting && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          )}
        </div>

        {/* Security Notice */}
        <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-6">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500/80" />
          <span>Acesso exclusivo para assinantes · Dados isolados por conta</span>
        </div>
      </div>
    </div>
  );
}
