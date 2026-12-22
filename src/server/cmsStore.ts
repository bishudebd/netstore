import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_ROLE_MATRIX,
  DEFAULT_SITE_CONFIG,
  type MarketingCampaign,
  type RoleMatrix,
  type SecurityEventLog,
  type SiteConfig,
  type SiteRevisionRecord,
} from '../shared/siteBuilder.ts';

export interface PersistedCmsState {
  published: SiteConfig;
  draft: SiteConfig;
  revisions: SiteRevisionRecord[];
  roleMatrix: RoleMatrix;
  campaigns: MarketingCampaign[];
  securityLogs: SecurityEventLog[];
}

const DATA_DIR = path.resolve(process.cwd(), 'private_uploads');
const STATE_PATH = path.resolve(DATA_DIR, 'cms_state.json');

function defaultState(): PersistedCmsState {
  const now = new Date().toISOString();
  const seedConfig: SiteConfig = { ...DEFAULT_SITE_CONFIG, updatedAt: now };
  return {
    published: seedConfig,
    draft: seedConfig,
    revisions: [
      {
        id: 'rev-1',
        revision: 1,
        label: 'Initial NETDigital Storefront',
        status: 'published',
        createdBy: 'bishudeb@netoday.in',
        createdAt: now,
        config: seedConfig,
      },
    ],
    roleMatrix: { ...DEFAULT_ROLE_MATRIX },
    campaigns: [
      {
        id: 'cmp-welcome-mock',
        kind: 'banner',
        title: 'Free Tripura Exam Mock Series',
        message: 'Practice timed MCQs for TPSC, JRBT, and LDC & UDC with instant explanations.',
        ctaLabel: 'Start Free Mock Test',
        ctaHref: '/mock-tests',
        frequency: 'once_per_session',
        enabled: true,
        updatedAt: now,
      },
    ],
    securityLogs: [
      {
        id: 'sec-init',
        actorEmail: 'bishudeb@netoday.in',
        actorRole: 'super_admin',
        eventType: 'system_bootstrap',
        success: true,
        details: 'Initialized Super Admin Control System and verified RBAC permission matrix.',
        createdAt: now,
      },
    ],
  };
}

let cachedState: PersistedCmsState | null = null;

export function loadCmsState(): PersistedCmsState {
  if (cachedState) return cachedState;
  try {
    if (fs.existsSync(STATE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')) as PersistedCmsState;
      if (raw && raw.published && raw.draft && Array.isArray(raw.revisions)) {
        cachedState = raw;
        return cachedState;
      }
    }
  } catch {
    // Fall back safely to default state if corrupted
  }
  cachedState = defaultState();
  return cachedState;
}

export function saveCmsState(next: PersistedCmsState): void {
  cachedState = next;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const target = path.resolve(STATE_PATH);
    if (!target.startsWith(DATA_DIR + path.sep)) return;
    fs.writeFileSync(target, JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // Read-only filesystem safe — keep updated state in memory
  }
}

export function appendSecurityLog(
  state: PersistedCmsState,
  entry: Omit<SecurityEventLog, 'id' | 'createdAt'>
): void {
  state.securityLogs.unshift({
    id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    ...entry,
  });
  state.securityLogs = state.securityLogs.slice(0, 200);
}
