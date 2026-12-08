import React from 'react';
import { Layers, Network, Server, ShieldCheck } from 'lucide-react';
import { HeroBand, HeroHeadline } from '../components/ui';

const ROADMAP_ITEMS = [
  {
    title: 'Serial & lot-level cutover tracking',
    status: 'Planned',
    detail:
      'Switch by exact vehicle serial number or production batch rather than calendar date only, connected to shop-floor consumption scans.',
    icon: Layers,
  },
  {
    title: 'Shared capacity solver across changes',
    status: 'Planned',
    detail:
      'Optimize multiple engineering changes together when they share the same supplier weekly capacity or subassembly buffer.',
    icon: Network,
  },
  {
    title: 'Live SAP S/4HANA & PLM connectors',
    status: 'Planned',
    detail:
      'Two-way sync with SAP MM/PP and Teamcenter / Windchill ECN workflows with automated triggers.',
    icon: Server,
  },
  {
    title: 'Enterprise sign-off & SSO',
    status: 'Planned',
    detail:
      'Single sign-on replacing the prototype role switcher, paired with immutable ISO-9001 / IATF-16949 e-signature records.',
    icon: ShieldCheck,
  },
];

export function RoadmapPage() {
  return (
    <div>
      <HeroBand>
        <div className="space-y-3 max-w-2xl">
          <div className="font-mono text-xs uppercase tracking-wider text-[var(--accent-text)]">
            Architecture &amp; roadmap
          </div>
          <HeroHeadline
            text="Where ChangeShield goes next"
            emphasizeWord="next"
            secondaryWords={['ChangeShield']}
          />
          <p className="text-[15px] leading-relaxed text-[var(--hero-text-2)]">
            ChangeShield keeps deterministic material math separate from natural-language explanation. The capabilities below are planned for production rollout after this prototype.
          </p>
        </div>
      </HeroBand>

      <div className="relative z-10 mx-auto -mt-10 max-w-[1200px] px-4 pb-12 sm:px-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {ROADMAP_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="ct-card-lift p-6 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--ink)] text-[var(--accent)] dark:bg-[var(--secondary-accent-tint)] dark:text-[var(--secondary-accent-text)] shrink-0">
                      <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                    </span>
                    <h2 className="font-display text-lg font-bold text-[var(--text)]">
                      {item.title}
                    </h2>
                  </div>
                  <span className="rounded-[6px] border border-[var(--border)] bg-[var(--surface-raised)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-2)] shrink-0">
                    {item.status}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-[var(--text-2)]">{item.detail}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
