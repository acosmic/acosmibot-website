import React from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { upgradePath } from '@/lib/plans';

/** A short, honest explanation of a Pro/Max feature with the upgrade link. */
export const LockedFeature: React.FC<{ guildId: string; title: string; children: React.ReactNode }> = ({ guildId, title, children }) => (
  <section className="ai-locked-feature" aria-label={title}>
    <div className="ai-locked-feature__signal" aria-hidden="true"><Lock size={20} /></div>
    <div className="ai-locked-feature__body">
      <span className="ai-locked-feature__kicker">Pro and Max</span>
      <h2>{title}</h2>
      {children}
      <Link to={upgradePath(guildId)+"&task=ai"} className="btn primary">Unlock with Pro</Link>
    </div>
  </section>
);
