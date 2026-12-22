import type { IconType } from 'react-icons';
import {
  FaBluesky,
  FaFacebook,
  FaInstagram,
  FaLinkedinIn,
  FaThreads,
  FaTiktok,
  FaXTwitter,
  FaYoutube,
} from 'react-icons/fa6';
import { SiSubstack } from 'react-icons/si';
import type { Platform } from './data/types';

const ICONS: Partial<Record<Platform, IconType>> = {
  instagram: FaInstagram,
  tiktok: FaTiktok,
  youtube: FaYoutube,
  threads: FaThreads,
  x: FaXTwitter,
  facebook: FaFacebook,
  linkedin: FaLinkedinIn,
  substack: SiSubstack,
  bluesky: FaBluesky,
};

/** The platform's logo. Decorative: always pair it with a visible or aria label. */
export function PlatformIcon({ platform }: { platform: Platform }) {
  const Icon = ICONS[platform];
  return Icon ? <Icon aria-hidden="true" /> : <span aria-hidden="true">•</span>;
}
