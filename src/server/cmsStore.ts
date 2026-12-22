import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_ROLE_MATRIX,
  DEFAULT_SITE_CONFIG,
  type AdminProfileRecord,
  type AdminSessionRecord,
  type LoginHistoryEntry,
  type MarketingCampaign,
  type RoleMatrix,
  type SecurityEventLog,
  type SiteConfig,
  type SiteRevisionRecord,
  type VerificationRequest,
} from '../shared/siteBuilder.ts';
import {
  DEFAULT_CMS_MENUS,
  type CmsMediaItem,
  type CmsMenusConfig,
  type CmsPageRecord,
  type CmsPublishHistoryRecord,
  type CmsWorkflowState,
} from '../shared/cmsBuilder.ts';

export interface PersistedCmsState {
  published: SiteConfig;
  draft: SiteConfig;
  revisions: SiteRevisionRecord[];
  roleMatrix: RoleMatrix;
  campaigns: MarketingCampaign[];
  securityLogs: SecurityEventLog[];
  verifications: VerificationRequest[];
  adminProfile: AdminProfileRecord;
  adminSessions: AdminSessionRecord[];
  loginHistory: LoginHistoryEntry[];
  pages: CmsPageRecord[];
  menus: CmsMenusConfig;
  media: CmsMediaItem[];
  publishHistory: CmsPublishHistoryRecord[];
  workflow: CmsWorkflowState;
}

const DATA_DIR = path.resolve(process.cwd(), 'private_uploads');
const STATE_PATH = path.resolve(DATA_DIR, 'cms_state.json');

function defaultVerifications(now: string): VerificationRequest[] {
  return [
    {
      id: 'ver-prod-1',
      entityType: 'product',
      entityId: 'prod-tripura-gk-500',
      title: 'Tripura GK 500+ MCQ Master Edition',
      summary: 'Verify latest 2026 Tripura state statistics and syllabus mapping before next release.',
      status: 'pending',
      requestedBy: 'editorial@netoday.in',
      reviewNote: '',
      createdAt: now,
    },
    {
      id: 'ver-mt-1',
      entityType: 'mock_test',
      entityId: 'mt-tripura-gk-heritage',
      title: 'Tripura GK & Heritage Mock Test',
      summary: 'Confirm answer key explanations and negative marking configuration.',
      status: 'pending',
      requestedBy: 'exams@netoday.in',
      reviewNote: '',
      createdAt: now,
    },
  ];
}

function defaultProfile(now: string): AdminProfileRecord {
  return {
    email: 'bishudeb@netoday.in',
    displayName: 'Bishudeb (Super Admin)',
    role: 'super_admin',
    phone: '',
    bio: 'Founder & Super Administrator — NETDigital by BorokFy Technologies.',
    avatarUrl: '',
    twoFactorEnabled: false,
    sessionTimeoutMinutes: 60,
    passwordLastChangedAt: now,
    updatedAt: now,
  };
}

function defaultSessions(now: string): AdminSessionRecord[] {
  return [
    {
      id: 'sess-current-preview',
      actorEmail: 'bishudeb@netoday.in',
      deviceLabel: 'Active Admin Console Session',
      ipSummary: 'Current device',
      createdAt: now,
      lastSeenAt: now,
      isCurrent: true,
    },
  ];
}

function defaultLoginHistory(now: string): LoginHistoryEntry[] {
  return [
    {
      id: 'login-init',
      actorEmail: 'bishudeb@netoday.in',
      deviceLabel: 'Super Admin Console',
      ipSummary: 'Current device',
      outcome: 'success',
      createdAt: now,
    },
  ];
}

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
    verifications: defaultVerifications(now),
    adminProfile: defaultProfile(now),
    adminSessions: defaultSessions(now),
    loginHistory: defaultLoginHistory(now),
    pages: [
      {
        id: 'page-home',
        slug: 'home',
        title: 'Storefront Homepage',
        summary: 'Primary NETDigital landing storefront powered by Website Customizer sections.',
        status: 'published',
        isHomepage: true,
        seoTitle: 'NEToday Digital Store – Study Materials for Tripura & Competitive Exams',
        metaDescription: 'Exam-focused PDF bundles, MCQs, and free online mock tests for Tripura, JRBT, LDC & UDC.',
        sections: [],
        version: 1,
        createdBy: 'bishudeb@netoday.in',
        updatedAt: now,
        publishedAt: now,
      },
    ],
    menus: { ...DEFAULT_CMS_MENUS, updatedAt: now },
    media: [],
    publishHistory: [
      {
        id: 'pub-init',
        revision: 1,
        action: 'published',
        label: 'Initial NETDigital Storefront',
        actorEmail: 'bishudeb@netoday.in',
        createdAt: now,
      },
    ],
    workflow: {
      status: 'published',
      version: 1,
    },
  };
}

let cachedState: PersistedCmsState | null = null;

export function loadCmsState(): PersistedCmsState {
  if (cachedState) return cachedState;
  const now = new Date().toISOString();
  try {
    if (fs.existsSync(STATE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')) as Partial<PersistedCmsState>;
      if (raw && raw.published && raw.draft && Array.isArray(raw.revisions)) {
        cachedState = {
          published: raw.published,
          draft: raw.draft,
          revisions: raw.revisions,
          roleMatrix: { ...DEFAULT_ROLE_MATRIX, ...(raw.roleMatrix || {}) },
          campaigns: Array.isArray(raw.campaigns) ? raw.campaigns : [],
          securityLogs: Array.isArray(raw.securityLogs) ? raw.securityLogs : [],
          verifications: Array.isArray(raw.verifications) ? raw.verifications : defaultVerifications(now),
          adminProfile: raw.adminProfile ? { ...defaultProfile(now), ...raw.adminProfile } : defaultProfile(now),
          adminSessions: Array.isArray(raw.adminSessions) && raw.adminSessions.length > 0
            ? raw.adminSessions
            : defaultSessions(now),
          loginHistory: Array.isArray(raw.loginHistory) && raw.loginHistory.length > 0
            ? raw.loginHistory
            : defaultLoginHistory(now),
          pages: Array.isArray(raw.pages) && raw.pages.length > 0
            ? raw.pages
            : defaultState().pages,
          menus: raw.menus ? { ...DEFAULT_CMS_MENUS, ...raw.menus } : { ...DEFAULT_CMS_MENUS, updatedAt: now },
          media: Array.isArray(raw.media) ? raw.media : [],
          publishHistory: Array.isArray(raw.publishHistory) ? raw.publishHistory : [],
          workflow: raw.workflow ? raw.workflow : { status: 'published', version: raw.published.revision || 1 },
        };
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

export function appendLoginHistory(
  state: PersistedCmsState,
  entry: Omit<LoginHistoryEntry, 'id' | 'createdAt'>
): void {
  state.loginHistory.unshift({
    id: `login-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    ...entry,
  });
  state.loginHistory = state.loginHistory.slice(0, 100);
}

export function appendPublishHistory(
  state: PersistedCmsState,
  entry: Omit<CmsPublishHistoryRecord, 'id' | 'createdAt'>
): void {
  state.publishHistory.unshift({
    id: `pub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    ...entry,
  });
  state.publishHistory = state.publishHistory.slice(0, 100);
}

/**
 * Scan active theme, published/draft sections, and custom pages to detect where a media URL is referenced.
 */
export function computeMediaUsageRefs(state: PersistedCmsState, url: string): string[] {
  if (!url) return [];
  const refs: string[] = [];
  if (state.draft.appearance.logoUrl === url || state.published.appearance.logoUrl === url) {
    refs.push('Global Logo');
  }
  if (state.draft.appearance.faviconUrl === url || state.published.appearance.faviconUrl === url) {
    refs.push('Global Favicon');
  }
  for (const s of state.draft.sections) {
    if (s.imageUrl === url) refs.push(`Draft Section: ${s.label}`);
  }
  for (const s of state.published.sections) {
    if (s.imageUrl === url && !refs.includes(`Draft Section: ${s.label}`)) {
      refs.push(`Live Section: ${s.label}`);
    }
  }
  for (const p of state.pages) {
    if (p.status === 'trashed') continue;
    for (const s of p.sections) {
      if (s.imageUrl === url) refs.push(`Page /${p.slug}: ${s.label}`);
    }
  }
  return refs;
}

export const PUBLIC_MEDIA_DIR = path.resolve(process.cwd(), 'public_media');

