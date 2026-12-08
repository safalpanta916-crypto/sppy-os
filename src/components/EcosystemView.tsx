import {
  ArrowUpRight,
  Github,
  Globe,
  Layers,
  Linkedin,
  Radar,
  Shield,
} from 'lucide-react';
import { OWNER_CREDITS, SPPYNTEX_ECOSYSTEM } from '../shared/ecosystem';
import type { UserPreferences } from '../shared/types';

interface EcosystemViewProps {
  preferences: UserPreferences;
}

const ICON_MAP = {
  globe: Globe,
  shield: Shield,
  radar: Radar,
  layers: Layers,
  github: Github,
  linkedin: Linkedin,
};

export function EcosystemView({ preferences }: EcosystemViewProps) {
  const isLight = preferences.theme === 'light';
  const cardCls = isLight
    ? 'bg-white border border-slate-200 rounded-xl'
    : 'bg-[#0E1412] border border-emerald-500/18 rounded-xl';

  return (
    <div className="space-y-8">
      <div className="border-b border-emerald-500/15 pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">SPPyntex Ecosystem</h1>
          <p className="text-sm text-slate-400">
            Official digital platforms, cybersecurity environments, and engineering profiles by Safal Panta.
          </p>
        </div>
        <img
          src={OWNER_CREDITS.assets.logoPath}
          alt="SPPyntex official logo"
          className="h-14 w-14 rounded-xl object-cover border border-emerald-500/25 shrink-0"
          referrerPolicy="no-referrer"
        />
      </div>

      {/* Founder & Creator Attribution */}
      <section className={`${cardCls} p-6 md:p-8`}>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-4 lg:col-span-3">
            <img
              src={OWNER_CREDITS.assets.founderPhotoPath}
              alt="Safal Panta — Founder of SPPyntex and Creator of SPPY-OS"
              className="w-full max-w-[260px] aspect-square rounded-xl object-cover object-top border border-emerald-500/25 mx-auto md:mx-0"
              referrerPolicy="no-referrer"
            />
          </div>
          <div className="md:col-span-8 lg:col-span-9 space-y-3">
            <p className="text-xs font-mono text-emerald-400">FOUNDER &amp; CREATOR</p>
            <h2 className="font-display text-2xl md:text-3xl font-semibold">Safal Panta</h2>
            <p className="text-sm font-medium text-cyan-400">
              Founder of SPPyntex · Creator and Developer of SPPY-OS
            </p>
            <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
              SPPY-OS is designed and developed by Safal Panta as a personal command environment uniting voice-controlled operations, secure macOS automation, cybersecurity diagnostics, and the broader SPPyntex ecosystem.
            </p>
            <p className="text-xs text-slate-400 pt-1">{OWNER_CREDITS.creditLine}</p>
          </div>
        </div>
      </section>

      {/* Official Ecosystem Links Grid */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold">Official SPPyntex Platforms &amp; Profiles</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {SPPYNTEX_ECOSYSTEM.map((item) => {
            const Icon = ICON_MAP[item.iconKey];
            return (
              <a
                key={item.id}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`${cardCls} p-5 flex flex-col justify-between gap-4 hover:border-emerald-400/60 transition-colors group`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Icon className="h-5 w-5 text-emerald-400" />
                      <span className="text-xs text-slate-400">{item.category}</span>
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-emerald-400 transition-colors" />
                  </div>
                  <h3 className="font-display text-base font-semibold group-hover:text-emerald-300 transition-colors">
                    {item.name}
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.description}</p>
                </div>
                <p className="font-mono text-[11px] text-cyan-400 truncate border-t border-emerald-500/12 pt-3">
                  {item.url}
                </p>
              </a>
            );
          })}
        </div>
      </section>
    </div>
  );
}
