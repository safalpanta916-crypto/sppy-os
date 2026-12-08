import { ApprovedApplication } from './types';

export interface EcosystemLink {
  id: string;
  name: string;
  category: string;
  url: string;
  description: string;
  iconKey: 'globe' | 'shield' | 'radar' | 'layers' | 'github' | 'linkedin';
}

export const SPPYNTEX_ECOSYSTEM: EcosystemLink[] = [
  {
    id: 'sppyntex-main',
    name: 'SPPyntex Official Portal',
    category: 'Parent Organization',
    url: 'https://sppyntex.vercel.app/',
    description:
      'Primary digital headquarters of SPPyntex — showcasing engineering systems, vision, and core initiatives founded by Safal Panta.',
    iconKey: 'globe',
  },
  {
    id: 'sppyntex-security',
    name: 'SPPyntex Security',
    category: 'Cybersecurity Platform',
    url: 'https://sppyntexsecurity.netlify.app/',
    description:
      'Dedicated cybersecurity platform delivering defense workflows, threat intelligence, and security analysis tools.',
    iconKey: 'shield',
  },
  {
    id: 'sppyntex-simulator',
    name: 'Cyber Attack Simulator',
    category: 'Training & Simulation',
    url: 'https://sppyntex.netlify.app/',
    description:
      'Interactive cyber attack simulation environment built for defensive readiness, scenario analysis, and security training.',
    iconKey: 'radar',
  },
  {
    id: 'sppyntex-platform',
    name: 'SPPyntex Lab Platform',
    category: 'Ecosystem Platform',
    url: 'https://sppy.lovable.app/',
    description:
      'Extended SPPyntex digital workspace and connected web platform within the personal engineering ecosystem.',
    iconKey: 'layers',
  },
  {
    id: 'safal-github',
    name: 'GitHub — Safal Panta',
    category: 'Source & Engineering',
    url: 'https://github.com/safalpanta916-crypto',
    description:
      'Official GitHub repositories, open engineering builds, and technical development archives by Safal Panta.',
    iconKey: 'github',
  },
  {
    id: 'safal-linkedin',
    name: 'LinkedIn — Safal Panta',
    category: 'Founder Profile',
    url: 'https://www.linkedin.com/in/safal-panta-a69958415/',
    description:
      'Official professional profile of Safal Panta, Founder of SPPyntex and Creator of SPPY-OS.',
    iconKey: 'linkedin',
  },
];

export const APPROVED_APPLICATIONS: ApprovedApplication[] = [
  {
    id: 'vscode',
    label: 'VS Code',
    category: 'development',
    macAppName: 'Visual Studio Code',
    description: 'Primary code editor and workspace',
  },
  {
    id: 'terminal',
    label: 'Terminal',
    category: 'system',
    macAppName: 'Terminal',
    description: 'macOS command-line shell',
  },
  {
    id: 'finder',
    label: 'Finder',
    category: 'system',
    macAppName: 'Finder',
    description: 'macOS file system explorer',
  },
  {
    id: 'safari',
    label: 'Safari',
    category: 'browser',
    macAppName: 'Safari',
    description: 'Apple native web browser',
  },
  {
    id: 'chrome',
    label: 'Google Chrome',
    category: 'browser',
    macAppName: 'Google Chrome',
    description: 'Chromium web browser',
  },
  {
    id: 'arc',
    label: 'Arc',
    category: 'browser',
    macAppName: 'Arc',
    description: 'Modern workspace browser',
  },
  {
    id: 'system_settings',
    label: 'System Settings',
    category: 'system',
    macAppName: 'System Settings',
    description: 'macOS system preferences and privacy settings',
  },
  {
    id: 'calendar',
    label: 'Calendar',
    category: 'productivity',
    macAppName: 'Calendar',
    description: 'macOS schedule and calendar',
  },
  {
    id: 'notes',
    label: 'Notes',
    category: 'productivity',
    macAppName: 'Notes',
    description: 'Quick desktop notes',
  },
  {
    id: 'sppyntex_workspace',
    label: 'SPPyntex Project',
    category: 'development',
    macAppName: 'Visual Studio Code',
    description: 'Configured SPPyntex local project folder',
  },
];

export const OWNER_CREDITS = {
  productName: 'SPPY-OS',
  parentBrand: 'SPPyntex',
  founder: 'Safal Panta',
  creditLine: 'SPPY-OS — Designed and developed by Safal Panta. Founder of SPPyntex.',
  assets: {
    logoPath: '/assets/aistudio/sppyntexlogo_cfc41181.jpg',
    founderPhotoPath: '/assets/aistudio/safal_468e0d6e.jpg',
  },
};
