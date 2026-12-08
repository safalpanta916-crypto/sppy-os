import { useCallback, useEffect, useState } from 'react';
import { OWNER_CREDITS } from './shared/ecosystem';
import type {
  ActivityEvent,
  ApiNamingConfig,
  CompanionStatus,
  ConversationEntry,
  IntelligenceStatus,
  PersonalMode,
  SppyView,
  UserPreferences,
} from './shared/types';
import {
  clearConversationHistory,
  loadActivityLog,
  loadConversationHistory,
  loadPreferences,
  resetAllLocalData,
  saveActivityLog,
  saveConversationHistory,
  savePreferences,
} from './services/preferences';
import { probeCompanion } from './services/companionClient';
import { parseJsonResponse } from './services/apiClient';
import { ApiNamesView } from './components/ApiNamesView';
import { BootScreen } from './components/BootScreen';
import { CommandDeck } from './components/CommandDeck';
import { EcosystemView } from './components/EcosystemView';
import { LocalCompanionView } from './components/LocalCompanionView';
import { OnboardingSequence } from './components/OnboardingSequence';
import { PersonalModesView } from './components/PersonalModesView';
import { SecurityToolboxView } from './components/SecurityToolboxView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';

export default function App() {
  const [preferences, setPreferences] = useState<UserPreferences>(() => loadPreferences());
  const [showBoot, setShowBoot] = useState<boolean>(() => loadPreferences().initialized);
  const [activeView, setActiveView] = useState<SppyView>('dashboard');
  const [activeMode, setActiveMode] = useState<PersonalMode>('developer');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [conversation, setConversation] = useState<ConversationEntry[]>(() =>
    loadPreferences().saveConversationHistory ? loadConversationHistory() : [],
  );
  const [activityLog, setActivityLog] = useState<ActivityEvent[]>(() => loadActivityLog());

  const [intelligenceStatus, setIntelligenceStatus] = useState<IntelligenceStatus>({
    configured: false,
    provider: 'gemini',
    model: 'gemini-4-hydrogen',
  });

  const [companion, setCompanion] = useState<CompanionStatus>({
    connected: false,
    authenticated: false,
    automationEnabled: false,
  });

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [preferences.theme]);

  const refreshCompanion = useCallback(async () => {
    const status = await probeCompanion(preferences.companionUrl);
    setCompanion(status);
  }, [preferences.companionUrl]);

  useEffect(() => {
    fetch('/api/config/api-names')
      .then((res) =>
        parseJsonResponse<{ apiNaming?: ApiNamingConfig; intelligence?: IntelligenceStatus }>(
          res,
          'Failed to load API configuration',
        ),
      )
      .then((data) => {
        if (data.intelligence) setIntelligenceStatus(data.intelligence);
        if (data.apiNaming) {
          setPreferences((prev) => {
            const next = { ...prev, apiNaming: data.apiNaming! };
            savePreferences(next);
            return next;
          });
        }
      })
      .catch(() => {
        // ignore transient network check
      });
  }, []);

  useEffect(() => {
    void refreshCompanion();
    const id = setInterval(() => {
      void refreshCompanion();
    }, 15000);
    return () => clearInterval(id);
  }, [refreshCompanion]);

  const handleUpdatePreferences = useCallback((next: UserPreferences) => {
    setPreferences(next);
    savePreferences(next);
  }, []);

  const handleAddConversation = useCallback(
    (entry: ConversationEntry) => {
      setConversation((prev) => {
        const next = [...prev, entry].slice(-60);
        if (preferences.saveConversationHistory) {
          saveConversationHistory(next);
        }
        return next;
      });
    },
    [preferences.saveConversationHistory],
  );

  const handleAddActivity = useCallback(
    (event: Omit<ActivityEvent, 'id' | 'timestamp'>) => {
      const full: ActivityEvent = {
        ...event,
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
      };
      setActivityLog((prev) => {
        const next = [full, ...prev].slice(0, 80);
        saveActivityLog(next);
        return next;
      });
    },
    [],
  );

  const handleClearHistory = () => {
    setConversation([]);
    clearConversationHistory();
  };

  const handleResetSystem = () => {
    resetAllLocalData();
    const fresh = loadPreferences();
    setPreferences(fresh);
    setConversation([]);
    setActivityLog([]);
    setShowBoot(false);
    setActiveView('dashboard');
  };

  if (!preferences.initialized) {
    return (
      <OnboardingSequence
        initialPreferences={preferences}
        onComplete={(completedPrefs) => {
          handleUpdatePreferences(completedPrefs);
          void refreshCompanion();
        }}
      />
    );
  }

  const isLight = preferences.theme === 'light';

  return (
    <div
      className={`min-h-screen flex flex-col md:flex-row ${
        isLight ? 'bg-slate-100 text-slate-900' : 'bg-[#060908] text-[#ECFDF5]'
      }`}
    >
      {showBoot && (
        <BootScreen
          operatorName={preferences.operatorName}
          assistantName={preferences.assistantName}
          onDone={() => setShowBoot(false)}
        />
      )}

      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        preferences={preferences}
        companion={companion}
        mobileOpen={mobileMenuOpen}
        onToggleMobile={() => setMobileMenuOpen((o) => !o)}
      />

      <div className="flex-1 min-w-0 flex flex-col justify-between">
        <main className="p-5 md:p-8 max-w-[1320px] w-full mx-auto">
          {activeView === 'dashboard' && (
            <CommandDeck
              preferences={preferences}
              companion={companion}
              intelligenceStatus={intelligenceStatus}
              conversation={conversation}
              activityLog={activityLog}
              onAddConversation={handleAddConversation}
              onAddActivity={handleAddActivity}
              onSwitchView={setActiveView}
              onSwitchMode={(mode) => {
                setActiveMode(mode);
                setActiveView('modes');
              }}
            />
          )}

          {activeView === 'modes' && (
            <PersonalModesView
              activeMode={activeMode}
              onSelectMode={setActiveMode}
              preferences={preferences}
              companion={companion}
              onAddActivity={handleAddActivity}
              onSwitchView={setActiveView}
            />
          )}

          {activeView === 'security' && (
            <SecurityToolboxView
              preferences={preferences}
              onAddActivity={handleAddActivity}
            />
          )}

          {activeView === 'companion' && (
            <LocalCompanionView
              preferences={preferences}
              companion={companion}
              onUpdatePreferences={handleUpdatePreferences}
              onRefreshCompanion={refreshCompanion}
              onAddActivity={handleAddActivity}
            />
          )}

          {activeView === 'api-names' && (
            <ApiNamesView
              preferences={preferences}
              intelligenceStatus={intelligenceStatus}
              onUpdatePreferences={handleUpdatePreferences}
              onIntelligenceUpdated={setIntelligenceStatus}
            />
          )}

          {activeView === 'ecosystem' && <EcosystemView preferences={preferences} />}

          {activeView === 'settings' && (
            <SettingsView
              preferences={preferences}
              intelligenceStatus={intelligenceStatus}
              companion={companion}
              activityLog={activityLog}
              conversation={conversation}
              onUpdatePreferences={handleUpdatePreferences}
              onRefreshCompanion={refreshCompanion}
              onSwitchView={setActiveView}
              onClearHistory={handleClearHistory}
              onResetSystem={handleResetSystem}
            />
          )}
        </main>

        <footer
          className={`px-6 py-4 border-t text-xs flex flex-col sm:flex-row items-center justify-between gap-2 ${
            isLight
              ? 'border-slate-200 text-slate-500'
              : 'border-emerald-500/12 text-slate-500'
          }`}
        >
          <span>{OWNER_CREDITS.creditLine}</span>
          <a
            href="https://sppyntex.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-emerald-400 transition-colors"
          >
            SPPyntex Ecosystem
          </a>
        </footer>
      </div>
    </div>
  );
}
