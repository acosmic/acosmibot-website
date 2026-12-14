import type { CSSProperties } from 'react';

type Role = { name: string; color?: number };

// Discord uses 0 for the server's default color. Keep the exact RGB for custom
// roles and give darker colors a light backing so the name stays legible.
export function roleStyle(role?: Role): CSSProperties | undefined {
  const rgb = Number(role?.color);
  if (!Number.isInteger(rgb) || rgb <= 0 || rgb > 0xffffff) return;
  const [r, g, b] = [16, 8, 0].map(shift => {
    const component = ((rgb >> shift) & 255) / 255;
    return component <= .04045 ? component / 12.92 : ((component + .055) / 1.055) ** 2.4;
  });
  const dark = .2126 * r + .7152 * g + .0722 * b < .18;
  return { color: '#' + rgb.toString(16).padStart(6, '0'), backgroundColor: dark ? '#fff' : '#05090e' };
}

export function RoleName({ role }: { role?: Role }) {
  return <span className="discord-role-name" style={roleStyle(role)}>@{role?.name.replace(/^@/, '') || 'unavailable'}</span>;
}
