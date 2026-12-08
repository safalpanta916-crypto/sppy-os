import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ApiNamedEntry,
  ApiNamingConfig,
  IntelligenceStatus,
  UserPreferences,
} from '../shared/types';
import { parseJsonResponse } from '../services/apiClient';
import { DEFAULT_API_NAMING } from '../services/preferences';

interface ApiNamesViewProps {
  preferences: UserPreferences;
  intelligenceStatus: IntelligenceStatus;
  onUpdatePreferences: (next: UserPreferences) => void;
  onIntelligenceUpdated: (status: IntelligenceStatus) => void;
}

const MODEL_PRESETS = ['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-3.1-flash-lite'];

function cloneConfig(cfg: ApiNamingConfig): ApiNamingConfig {
  return {
    coreDisplayName: cfg.coreDisplayName,
    coreProviderName: cfg.coreProviderName,
    coreModelName: cfg.coreModelName,
    entries: cfg.entries.map((e) => ({ ...e })),
  };
}

function validateDraft(draft: ApiNamingConfig): string | null {
  if (!draft.coreDisplayName.trim() || draft.coreDisplayName.trim().length > 60) {
    return 'Core Engine Display Name is required (1–60 characters).';
  }
  if (!/^[a-z0-9._-]{2,40}$/.test(draft.coreProviderName.trim().toLowerCase())) {
    return 'Provider Name must be 2–40 lowercase characters (letters, numbers, ., _, -).';
  }
  if (!/^[a-zA-Z0-9._:/-]{2,80}$/.test(draft.coreModelName.trim())) {
    return 'Model Name must be 2–80 valid characters (letters, numbers, ., _, :, /, -).';
  }

  const seenNames = new Set<string>();
  for (let i = 0; i < draft.entries.length; i++) {
    const e = draft.entries[i];
    const name = e.apiName.trim();
    if (!name || name.length > 80) {
      return `Endpoint #${i + 1} requires a valid name (1–80 characters).`;
    }
    const lower = name.toLowerCase();
    if (seenNames.has(lower)) {
      return `Duplicate endpoint name: "${name}". Each endpoint must have a unique name.`;
    }
    seenNames.add(lower);

    if (!e.providerName.trim()) {
      return `Endpoint "${name}" requires a Provider Name.`;
    }
    if (!e.modelName.trim()) {
      return `Endpoint "${name}" requires a Model Name.`;
    }
    const route = e.routePath.trim();
    if (!route || (!route.startsWith('/') && !/^https?:\/\//i.test(route))) {
      return `Endpoint "${name}" route must start with "/" or "http(s)://".`;
    }
  }

  return null;
}

export function ApiNamesView({
  preferences,
  intelligenceStatus,
  onUpdatePreferences,
  onIntelligenceUpdated,
}: ApiNamesViewProps) {
  const isLight = preferences.theme === 'light';
  const cardCls = isLight
    ? 'bg-white border border-slate-200 rounded-xl'
    : 'bg-[#0E1412] border border-emerald-500/18 rounded-xl';
  const subCls = isLight
    ? 'bg-slate-50 border border-slate-200 rounded-lg'
    : 'bg-[#080C0A] border border-emerald-500/12 rounded-lg';
  const inputCls = `w-full rounded-lg px-3 py-2 text-xs font-mono border focus:outline-none focus:border-emerald-400 ${
    isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-[#080C0A] border-emerald-500/20 text-white'
  }`;

  const [savedConfig, setSavedConfig] = useState<ApiNamingConfig>(() =>
    cloneConfig(preferences.apiNaming),
  );
  const [draft, setDraft] = useState<ApiNamingConfig>(() =>
    cloneConfig(preferences.apiNaming),
  );
  const [saving, setSaving] = useState(false);
  const [loadingBackend, setLoadingBackend] = useState(true);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // New endpoint form fields
  const [newApiName, setNewApiName] = useState('');
  const [newProviderName, setNewProviderName] = useState('');
  const [newModelName, setNewModelName] = useState('');
  const [newRoutePath, setNewRoutePath] = useState('');

  // Load persisted server configuration on mount
  useEffect(() => {
    let active = true;
    fetch('/api/config/api-names')
      .then((res) =>
        parseJsonResponse<{
          apiNaming: ApiNamingConfig;
          intelligence: IntelligenceStatus;
        }>(res, 'Unable to load server API configuration'),
      )
      .then((data) => {
        if (!active || !data.apiNaming) return;
        const cloned = cloneConfig(data.apiNaming);
        setSavedConfig(cloned);
        setDraft(cloneConfig(cloned));
        onUpdatePreferences({
          ...preferences,
          apiNaming: cloned,
        });
        if (data.intelligence) {
          onIntelligenceUpdated(data.intelligence);
        }
      })
      .catch(() => {
        // Fallback silently to local preferences if backend is unreachable
      })
      .finally(() => {
        if (active) setLoadingBackend(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(savedConfig),
    [draft, savedConfig],
  );

  const updateEntry = (id: string, patch: Partial<ApiNamedEntry>) => {
    setStatusBanner(null);
    setDraft((prev) => ({
      ...prev,
      entries: prev.entries.map((entry) =>
        entry.id === id ? { ...entry, ...patch } : entry,
      ),
    }));
  };

  const removeEntry = (id: string) => {
    setStatusBanner(null);
    setDraft((prev) => ({
      ...prev,
      entries: prev.entries.filter((entry) => entry.id !== id),
    }));
  };

  const handleAddEntry = (e: React.FormEvent) => {
    e.preventDefault();
    setStatusBanner(null);
    const trimmedName = newApiName.trim();
    if (!trimmedName) {
      setStatusBanner({ type: 'error', message: 'Enter an endpoint name before adding.' });
      return;
    }
    if (draft.entries.some((item) => item.apiName.trim().toLowerCase() === trimmedName.toLowerCase())) {
      setStatusBanner({
        type: 'error',
        message: `An endpoint named "${trimmedName}" already exists.`,
      });
      return;
    }
    const route = newRoutePath.trim() || '/api/custom';
    if (!route.startsWith('/') && !/^https?:\/\//i.test(route)) {
      setStatusBanner({
        type: 'error',
        message: 'Endpoint route must start with "/" or "http(s)://".',
      });
      return;
    }

    const nextEntry: ApiNamedEntry = {
      id: `api_${Date.now()}`,
      apiName: trimmedName,
      providerName: newProviderName.trim() || draft.coreProviderName,
      modelName: newModelName.trim() || draft.coreModelName,
      routePath: route,
      enabled: true,
    };

    setDraft((prev) => ({
      ...prev,
      entries: [...prev.entries, nextEntry],
    }));
    setNewApiName('');
    setNewProviderName('');
    setNewModelName('');
    setNewRoutePath('');
  };

  const handleSave = async () => {
    setStatusBanner(null);
    const normalizedDraft: ApiNamingConfig = {
      coreDisplayName: draft.coreDisplayName.trim(),
      coreProviderName: draft.coreProviderName.trim().toLowerCase(),
      coreModelName: draft.coreModelName.trim(),
      entries: draft.entries.map((e) => ({
        ...e,
        apiName: e.apiName.trim(),
        providerName: e.providerName.trim(),
        modelName: e.modelName.trim(),
        routePath: e.routePath.trim(),
      })),
    };

    const validationError = validateDraft(normalizedDraft);
    if (validationError) {
      setStatusBanner({ type: 'error', message: validationError });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/config/api-names', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(normalizedDraft),
      });
      const data = await parseJsonResponse<{
        ok?: boolean;
        apiNaming?: ApiNamingConfig;
        intelligence?: IntelligenceStatus;
        error?: string;
      }>(res, 'Failed to save configuration on the backend');
      if (!data.apiNaming) {
        throw new Error('Backend returned an incomplete configuration response.');
      }

      const persisted = cloneConfig(data.apiNaming);
      setSavedConfig(persisted);
      setDraft(cloneConfig(persisted));
      onUpdatePreferences({
        ...preferences,
        apiNaming: persisted,
      });
      if (data.intelligence) {
        onIntelligenceUpdated(data.intelligence);
      }
      setStatusBanner({
        type: 'success',
        message: `Configuration saved and active on backend (${persisted.coreProviderName} / ${persisted.coreModelName}).`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save API settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setDraft(cloneConfig(savedConfig));
    setStatusBanner(null);
  };

  const handleResetDefaults = () => {
    setDraft(cloneConfig(DEFAULT_API_NAMING));
    setStatusBanner(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-emerald-500/15 pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">API Names &amp; Registry</h1>
          <p className="text-sm text-slate-400">
            Configure Primary Core Engine provider/model names and manage named API endpoints. Private keys remain strictly server-side.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-500/20 text-xs font-medium text-slate-300 hover:text-white transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Defaults
          </button>
          <button
            type="button"
            onClick={handleCancel}
            disabled={!isDirty || saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-600 text-xs font-medium text-slate-300 hover:text-white disabled:opacity-40 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || loadingBackend}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-[#05110B] text-xs font-semibold hover:bg-emerald-400 disabled:opacity-40 transition-colors"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>

      {statusBanner && (
        <div
          role="status"
          className={`rounded-lg px-4 py-3 border text-xs flex items-center gap-2.5 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
              : 'bg-rose-500/12 border-rose-500/35 text-rose-300'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{statusBanner.message}</span>
        </div>
      )}

      {isDirty && !statusBanner && (
        <div className="rounded-lg px-4 py-2.5 border border-amber-500/30 bg-amber-500/10 text-xs text-amber-200">
          You have unsaved changes. Click Save Changes to apply them to the backend and persist across reloads.
        </div>
      )}

      {/* Primary Core Engine */}
      <section className={`${cardCls} p-6 space-y-5`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-lg font-semibold">Primary Core Engine</h2>
          </div>
          <span className="text-xs font-mono text-slate-400">
            Server Secret Status:{' '}
            <strong className={intelligenceStatus.configured ? 'text-emerald-400' : 'text-amber-400'}>
              {intelligenceStatus.configured ? 'Configured on Server' : 'Unconfigured on Server'}
            </strong>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="core-display-name" className="block text-xs text-slate-400 mb-1.5">
              Core Engine Display Name
            </label>
            <input
              id="core-display-name"
              type="text"
              value={draft.coreDisplayName}
              onChange={(e) => {
                setStatusBanner(null);
                setDraft((prev) => ({ ...prev, coreDisplayName: e.target.value }));
              }}
              placeholder="SPPY Core Engine"
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="core-provider-name" className="block text-xs text-slate-400 mb-1.5">
              Provider Name
            </label>
            <input
              id="core-provider-name"
              type="text"
              value={draft.coreProviderName}
              onChange={(e) => {
                setStatusBanner(null);
                setDraft((prev) => ({ ...prev, coreProviderName: e.target.value }));
              }}
              placeholder="gemini"
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="core-model-name" className="block text-xs text-slate-400 mb-1.5">
              Model Name
            </label>
            <input
              id="core-model-name"
              type="text"
              value={draft.coreModelName}
              onChange={(e) => {
                setStatusBanner(null);
                setDraft((prev) => ({ ...prev, coreModelName: e.target.value }));
              }}
              placeholder="gemini-4-hydrogen"
              className={inputCls}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-emerald-500/12">
          <p className="text-xs text-slate-400">
            Active backend routing uses <span className="font-mono text-emerald-400">{savedConfig.coreProviderName}</span> /{' '}
            <span className="font-mono text-emerald-400">{savedConfig.coreModelName}</span>.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-500">Model presets:</span>
            {MODEL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setStatusBanner(null);
                  setDraft((prev) => ({
                    ...prev,
                    coreProviderName: 'gemini',
                    coreModelName: preset,
                  }));
                }}
                className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-colors ${
                  draft.coreModelName === preset
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'border-emerald-500/15 text-slate-400 hover:text-white'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* API Endpoints Registry */}
      <section className={`${cardCls} p-6 space-y-5`}>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold">API Endpoints Registry</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Rename endpoints, toggle availability, remove entries, or register new API names.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            {draft.entries.length} endpoints
          </span>
        </div>

        <div className="space-y-3">
          {draft.entries.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              No API endpoints registered yet. Add one below.
            </p>
          ) : (
            draft.entries.map((entry) => (
              <div
                key={entry.id}
                className={`${subCls} p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center`}
              >
                <div className="md:col-span-3">
                  <label className="block text-[11px] text-slate-500 mb-1">Endpoint Name</label>
                  <input
                    type="text"
                    value={entry.apiName}
                    onChange={(e) => updateEntry(entry.id, { apiName: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[11px] text-slate-500 mb-1">Provider Name</label>
                  <input
                    type="text"
                    value={entry.providerName}
                    onChange={(e) => updateEntry(entry.id, { providerName: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[11px] text-slate-500 mb-1">Model / Engine Name</label>
                  <input
                    type="text"
                    value={entry.modelName}
                    onChange={(e) => updateEntry(entry.id, { modelName: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] text-slate-500 mb-1">Route / URL</label>
                  <input
                    type="text"
                    value={entry.routePath}
                    onChange={(e) => updateEntry(entry.id, { routePath: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="md:col-span-1 flex items-center justify-end gap-2.5 pt-4 md:pt-5">
                  <button
                    type="button"
                    onClick={() => updateEntry(entry.id, { enabled: !entry.enabled })}
                    className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                      entry.enabled
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                        : 'border-slate-600 text-slate-400'
                    }`}
                  >
                    {entry.enabled ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${entry.apiName}`}
                    onClick={() => removeEntry(entry.id)}
                    className="p-1.5 text-slate-500 hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Add New Endpoint */}
        <form
          onSubmit={handleAddEntry}
          className="border-t border-emerald-500/15 pt-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <div className="md:col-span-3">
            <label className="block text-xs text-slate-400 mb-1">New Endpoint Name</label>
            <input
              type="text"
              value={newApiName}
              onChange={(e) => setNewApiName(e.target.value)}
              placeholder="e.g., Threat Feed API"
              className={inputCls}
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs text-slate-400 mb-1">Provider Name</label>
            <input
              type="text"
              value={newProviderName}
              onChange={(e) => setNewProviderName(e.target.value)}
              placeholder={draft.coreProviderName || 'gemini'}
              className={inputCls}
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs text-slate-400 mb-1">Model / Engine Name</label>
            <input
              type="text"
              value={newModelName}
              onChange={(e) => setNewModelName(e.target.value)}
              placeholder={draft.coreModelName || 'gemini-4-hydrogen'}
              className={inputCls}
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">Route / URL</label>
            <input
              type="text"
              value={newRoutePath}
              onChange={(e) => setNewRoutePath(e.target.value)}
              placeholder="/api/custom"
              className={inputCls}
            />
          </div>
          <div className="md:col-span-1">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-emerald-500 text-[#05110B] text-xs font-semibold hover:bg-emerald-400 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
