import type { Platform } from './data/types';

export interface PlatformInfo {
  id: Platform;
  label: string;
  /** Used for the monogram shown when there is no profile picture. */
  color: string;
  /** How Claude reads this platform's numbers. */
  via: string;
}

/** Every platform the Overview page offers, in display order. */
export const PLATFORMS: PlatformInfo[] = [
  { id: 'instagram', label: 'Instagram', color: '#e1306c', via: 'vidIQ, or Chrome' },
  { id: 'tiktok', label: 'TikTok', color: '#25c5c0', via: 'vidIQ, or Chrome' },
  { id: 'youtube', label: 'YouTube', color: '#e53935', via: 'vidIQ, or Chrome' },
  { id: 'threads', label: 'Threads', color: '#8d98a9', via: 'vidIQ, or Chrome' },
  { id: 'x', label: 'X', color: '#8d98a9', via: 'vidIQ, or Chrome' },
  { id: 'facebook', label: 'Facebook', color: '#1877f2', via: 'vidIQ for Pages, Chrome for profiles' },
  { id: 'linkedin', label: 'LinkedIn', color: '#0a66c2', via: 'Chrome' },
  { id: 'substack', label: 'Substack', color: '#ff6719', via: 'Chrome' },
  { id: 'bluesky', label: 'Bluesky', color: '#1185fe', via: 'vidIQ, or Chrome' },
];

export function platformInfo(id: Platform): PlatformInfo {
  return PLATFORMS.find((p) => p.id === id) ?? { id, label: id, color: '#8d98a9', via: 'Chrome' };
}
