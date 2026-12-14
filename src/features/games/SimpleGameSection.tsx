import React from 'react';
import { FeatureToggle } from '@/components/ui';

interface SimpleGameSectionProps {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  label: string;
  description: string;
}

/** A game whose only server-configurable setting is whether it's enabled. */
export const SimpleGameSection: React.FC<SimpleGameSectionProps> = ({ enabled, onChange, label, description }) => (
  <FeatureToggle label={label} description={description} enabled={enabled} onChange={onChange} />
);
