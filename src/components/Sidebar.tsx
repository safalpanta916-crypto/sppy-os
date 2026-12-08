import {
  Compass,
  Cpu,
  Globe,
  Layers,
  Laptop,
  Menu,
  Settings,
  Shield,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { OWNER_CREDITS } from '../shared/ecosystem';
import type { CompanionStatus, SppyView, UserPreferences } from '../shared/types';

interface SidebarProps {
  activeView: SppyView;
  onSelectView: (view: SppyView) => void;
  preferences: UserPreferences;
  companion: CompanionStatus;
  mobileOpen: boolean;
  onToggleMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: SppyView;
  label: string;
  icon: typeof Cpu;
}> = [
  { id: 'dashboard', label: 'Command Deck', icon: Cpu },
  { id: 'modes', label: 'Personal Modes', icon: Layers },
  { id: 'security', label: 'Security Toolbox', icon: Shield },
  { id: 'companion', label: 'Local Companion', icon: Laptop },
  { id: 'api-names', label: 'API Names', icon: SlidersHorizontal },
  { id: 'ecosystem', label: 'SPPyntex Ecosystem', icon: Globe },
  { id: 'settings', label: 'Settings & About', icon: Settings },
];

export function Sidebar({
  activeView,
  onSelectView,
  preferences,
  companion,
  mobileOpen,
  onToggleMobile,
}: SidebarProps) {
  const isLight = preferences.theme === 'light';

  const navContent = (
    <div
      className={`flex flex-col h-full justify-between border-r ${
        isLight
          ? 'bg-slate-50 border-slate-200 text-slate-900'
          : 'bg-[#080C0A] border-emerald-500/15 text-slate-100'
      }`}
    >
      <div className="flex-1 min-h-0 flex flex-col">
        <div
          className={`flex items-center justify-between px-5 py-4 border-b shrink-0 ${
            isLight ? 'border-slate-200' : 'border-emerald-500/15'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={OWNER_CREDITS.assets.logoPath}
              alt="SPPyntex official logo"
              className="h-9 w-9 rounded-lg object-cover shrink-0 border border-emerald-500/25"
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0">
              <p className="font-display text-base font-semibold tracking-tight truncate">
                SPPY-OS
              </p>
              <p className={`text-xs truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                SPPyntex Core
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleMobile}
            aria-label="Close navigation menu"
            className="md:hidden p-1.5 rounded-md text-slate-400 hover:text-emerald-400"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="p-3 space-y-1 overflow-y-auto flex-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectView(item.id);
                  if (mobileOpen) onToggleMobile();
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? isLight
                      ? 'bg-emerald-600 text-white'
                      : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : isLight
                      ? 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                      : 'text-slate-400 hover:bg-[#0E1412] hover:text-slate-100 border border-transparent'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="px-4 py-3 shrink-0">
          <div
            className={`rounded-lg p-3 border text-xs ${
              isLight
                ? 'bg-white border-slate-200 text-slate-600'
                : 'bg-[#0E1412] border-emerald-500/15 text-slate-400'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-medium">Mac Companion</span>
              <span
                className={`font-mono ${
                  companion.connected && companion.authenticated
                    ? 'text-emerald-400'
                    : companion.connected
                      ? 'text-amber-400'
                      : 'text-slate-500'
                }`}
              >
                {companion.connected && companion.authenticated
                  ? 'Paired'
                  : companion.connected
                    ? 'Unpaired'
                    : 'Offline'}
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed">
              {companion.connected && companion.automationEnabled
                ? 'Desktop automation authorized.'
                : 'Enable in Local Companion to launch macOS apps.'}
            </p>
          </div>
        </div>
      </div>

      <div
        className={`p-4 border-t shrink-0 ${
          isLight ? 'border-slate-200' : 'border-emerald-500/15'
        }`}
      >
        <div className="flex items-center gap-3">
          <img
            src={OWNER_CREDITS.assets.founderPhotoPath}
            alt="Safal Panta — Founder of SPPyntex"
            className="h-10 w-10 rounded-lg object-cover object-top shrink-0 border border-emerald-500/25"
            referrerPolicy="no-referrer"
          />
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{preferences.operatorName}</p>
            <p className={`text-xs truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
              Founder · SPPyntex
            </p>
          </div>
        </div>
        <a
          href="https://sppyntex.vercel.app/"
          target="_blank"
          rel="noopener noreferrer"
          className={`mt-3 inline-flex items-center gap-1.5 text-xs transition-colors ${
            isLight ? 'text-emerald-700 hover:text-emerald-800' : 'text-emerald-400/90 hover:text-emerald-300'
          }`}
        >
          <Compass className="h-3.5 w-3.5" />
          <span>sppyntex.vercel.app</span>
        </a>
      </div>
    </div>
  );

  return (
    <>
      <header
        className={`md:hidden border-b sticky top-0 z-30 ${
          isLight
            ? 'bg-white/95 border-slate-200 text-slate-900'
            : 'bg-[#080C0A]/95 border-emerald-500/15 text-slate-100'
        }`}
      >
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <img
              src={OWNER_CREDITS.assets.logoPath}
              alt="SPPyntex logo"
              className="h-7 w-7 rounded object-cover"
              referrerPolicy="no-referrer"
            />
            <span className="font-display font-semibold text-sm">SPPY-OS</span>
          </div>
          <button
            type="button"
            onClick={onToggleMobile}
            aria-label="Open navigation menu"
            className="p-2 rounded-md border border-emerald-500/20 text-emerald-400"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>

        <nav
          aria-label="Mobile quick navigation"
          className="flex items-center gap-1.5 px-3 pb-2.5 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-emerald-500 text-[#05110B]'
                    : isLight
                      ? 'bg-slate-100 text-slate-700'
                      : 'bg-[#0E1412] text-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <aside className="hidden md:block w-[248px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="w-[260px] h-full">{navContent}</div>
          <button
            type="button"
            aria-label="Close overlay"
            onClick={onToggleMobile}
            className="flex-1 bg-black/60"
          />
        </div>
      )}
    </>
  );
}
