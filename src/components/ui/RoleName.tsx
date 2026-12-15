import type { CSSProperties } from 'react';

type Role = { name: string; color?: number };

// Zero means Discord uses the default text color.
export function roleStyle(role?: Role): CSSProperties | undefined {
  const rgb = Number(role?.color);
  if (!Number.isInteger(rgb) || rgb <= 0 || rgb > 0xffffff) return;
  return { color: '#' + rgb.toString(16).padStart(6, '0') };
}

export function RoleName({ role }: { role?: Role }) {
  return <span className="discord-role-name" style={roleStyle(role)}>@{role?.name.replace(/^@/, '') || 'unavailable'}</span>;
}
