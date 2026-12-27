import React, { useEffect, useState, useCallback } from 'react';
import { Sparkles, User as UserIcon, Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { AIProvider } from './context/AIContext.jsx';
import { ConfirmProvider } from './context/ConfirmContext.jsx';
import { apiRequest } from './lib/api.js';
import { getCurrentMonthKey } from './lib/format.js';
import LoginScreen from './components/LoginScreen.jsx';
import PWAInstallGate from './components/PWAInstallGate.jsx';
import AIStatusBanner from './components/AIStatusBanner.jsx';
import NotificationBanner from './components/NotificationBanner.jsx';
import { startPeriodicReminders } from './lib/notifications.js';
import MobileNavBar from './components/MobileNavBar.jsx';
import DashboardView from './components/DashboardView.jsx';
import TransactionsView from './components/TransactionsView.jsx';
import IncomeView from './components/IncomeView.jsx';
import SummaryView from './components/SummaryView.jsx';
import AdminPanel from './components/AdminPanel.jsx';
import VoiceModal from './components/VoiceModal.jsx';
import ManualEntryModal from './components/ManualEntryModal.jsx';
import ProfileSheet from './components/ProfileSheet.jsx';
import OnboardingTour from './components/OnboardingTour.jsx';

function AuthenticatedApp() {
  const { user, updateUserState } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [month, setMonth] = useState(getCurrentMonthKey());
  const [dashboardData, setDashboardData] = useState(null);
  const [loadingDash, setLoadingDash] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const [voiceOpen, setVoiceOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualType, setManualType] = useState('expense');
  const [editingTx, setEditingTx] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(() => !user?.has_seen_onboarding);

  const loadDashboard = useCallback(async () => {
    setLoadingDash(true);
    try {
      const data = await apiRequest(`/api/dashboard?month=${encodeURIComponent(month)}`);
      setDashboardData(data);
    } catch (err) {
      console.error('[Dashboard]', err);
    } finally {
      setLoadingDash(false);
    }
  }, [month]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, refreshKey]);

  // Open Voice modal automatically when launched from app icon shortcut (/?action=voice)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') === 'voice') {
      setVoiceOpen(true);
      params.delete('action');
      const qs = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
    }
  }, []);

  const triggerRefresh = () => {
    setRefreshKey((k) => k + 1);
  };

  const openManual = (type = 'expense') => {
    setEditingTx(null);
    setManualType(type);
    setManualOpen(true);
  };

  const openEditTx = (tx) => {
    setEditingTx(tx);
    setManualType(tx.type);
    setManualOpen(true);
  };

  const startTour = () => {
    setActiveTab('dashboard');
    setTimeout(() => setTourOpen(true), 120);
  };

  const completeTour = async () => {
    setTourOpen(false);
    if (!user?.has_seen_onboarding) {
      try {
        const res = await apiRequest('/api/auth/complete-onboarding', { method: 'POST' });
        if (res?.user) updateUserState(res.user);
      } catch {}
    }
  };

  const isAdmin = user?.role === 'admin';

  return (
    <AIProvider enabled={true}>
      <div className="min-h-screen bg-[#090f1d] text-slate-100 flex flex-col">
        {/* Mobile Native Sticky Header */}
        <header className="sticky top-0 z-30 glass-nav border-t-0 border-b border-slate-800/70 pt-safe">
          <div className="max-w-lg mx-auto flex items-center justify-between px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl overflow-hidden bg-[#0b1120] ring-1 ring-emerald-500/30 shrink-0">
                <img src="/logo.webp" alt="FinFlux" className="w-full h-full object-cover" />
              </div>
              <div>
                <h1 className="text-sm font-bold text-white leading-tight">FinFlux</h1>
                <p className="text-[10px] text-slate-400 leading-tight truncate max-w-[160px]">
                  Olá, {(user?.name || user?.email || '').split(' ')[0]}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isAdmin && activeTab !== 'summary' && (
                <button
                  onClick={() => setActiveTab('summary')}
                  className="w-9 h-9 rounded-xl glass-card flex items-center justify-center text-emerald-400 hover:bg-emerald-500/10 transition"
                  aria-label="Resumo IA"
                >
                  <Sparkles className="w-4 h-4" />
                </button>
              )}
              <button
                data-tour="profile-btn"
                onClick={() => setProfileOpen(true)}
                className="w-9 h-9 rounded-xl glass-card flex items-center justify-center text-slate-200 hover:text-emerald-300 transition"
                aria-label="Minha conta"
              >
                <UserIcon className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Auto-download AI model progress banner */}
        <AIStatusBanner />

        {/* Notification permission banner (non-lifetime subscribers only) */}
        <NotificationBanner user={user} />

        {/* Main Content */}
        <main className="flex-1">
          {activeTab === 'dashboard' && (
            <DashboardView
              month={month}
              onChangeMonth={setMonth}
              data={dashboardData}
              loading={loadingDash}
              refreshKey={refreshKey}
              onOpenVoice={() => setVoiceOpen(true)}
              onOpenManual={openManual}
              onGoToTransactions={() => setActiveTab('transactions')}
              onGoToSummary={() => setActiveTab('summary')}
              onEditTransaction={openEditTx}
            />
          )}

          {activeTab === 'transactions' && (
            <TransactionsView
              refreshKey={refreshKey}
              onOpenManual={openManual}
              onEditTransaction={openEditTx}
            />
          )}

          {activeTab === 'income' && (
            <IncomeView
              month={month}
              onChangeMonth={setMonth}
              dashboardData={dashboardData}
              refreshKey={refreshKey}
              onBillPaid={triggerRefresh}
              onOpenManual={openManual}
              onEditTransaction={openEditTx}
            />
          )}

          {activeTab === 'summary' && <SummaryView />}

          {activeTab === 'admin' && isAdmin && <AdminPanel onStartTour={startTour} />}
        </main>

        {/* Mobile Bottom Navigation Bar */}
        <MobileNavBar
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          onOpenVoice={() => setVoiceOpen(true)}
          isAdmin={isAdmin}
        />

        {/* Modals & Sheets */}
        <VoiceModal
          isOpen={voiceOpen}
          onClose={() => setVoiceOpen(false)}
          onSaved={triggerRefresh}
        />

        <ManualEntryModal
          isOpen={manualOpen}
          initialType={manualType}
          editingTransaction={editingTx}
          onClose={() => setManualOpen(false)}
          onSaved={triggerRefresh}
        />

        <ProfileSheet
          isOpen={profileOpen}
          onClose={() => setProfileOpen(false)}
          onGoToAdmin={() => setActiveTab('admin')}
          onGoToSummary={() => setActiveTab('summary')}
          onStartTour={startTour}
          onProfileUpdated={triggerRefresh}
        />

        <OnboardingTour isOpen={tourOpen} onComplete={completeTour} />
      </div>
    </AIProvider>
  );
}

function AppGate() {
  const { user, loading } = useAuth();

  // Run periodic reminders at root level so both active AND expired non-lifetime users receive them
  useEffect(() => {
    if (loading) return;
    const cleanup = startPeriodicReminders(user);
    return cleanup;
  }, [user, loading]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#090f1d] flex flex-col items-center justify-center gap-3">
        <div className="w-16 h-16 rounded-2xl overflow-hidden bg-[#0b1120] ring-1 ring-emerald-500/30 shadow-xl">
          <img src="/logo.webp" alt="FinFlux" className="w-full h-full object-cover" />
        </div>
        <Loader2 className="w-5 h-5 text-emerald-400 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <PWAInstallGate>
        <LoginScreen />
      </PWAInstallGate>
    );
  }

  // Key by user.id so switching accounts completely unmounts & isolates all React state!
  return <AuthenticatedApp key={user.id} />;
}

export default function App() {
  return (
    <ConfirmProvider>
      <AuthProvider>
        <AppGate />
      </AuthProvider>
    </ConfirmProvider>
  );
}
