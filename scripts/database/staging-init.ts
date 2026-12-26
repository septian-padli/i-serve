import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { and, eq, inArray, or, sql as drizzleSql } from 'drizzle-orm';
import type { DatabaseClient } from '../../src/infrastructure/database/client';
import {
  accounts,
  learningUnits,
  legalDocuments,
  userProfiles,
  users,
} from '../../src/infrastructure/database/schema';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import { getAssetStorage } from '../../src/infrastructure/storage';
import {
  STAGING_QA_ACCOUNTS,
  resolveStagingQaPasswords,
  type StagingQaAccountDefinition,
  type StagingQaAccountKey,
} from './qa-accounts';
import {
  formatDatabaseOwnershipMarker,
  formatStorageOwnershipMarker,
  isKnownWeakPassword,
  LIVE_UNRESOLVED_APPROVALS,
  resolveOwnership,
  SeedProfileRefusal,
  type BlockedApproval,
  type OwnershipResolution,
  type SeedEnvironment,
  type SeedProfileBucket,
  type SeedProfileTarget,
} from './seed-profile-guard';
import { createAssetStorageMarkerBucket } from './seed-profile';
import { SEED_UNITS } from './seed-content';
import {
  seedStagingAudio,
  type StagingAudioSeedReport,
} from './seed-staging-audio';
import {
  SEED_LEGAL_DOCUMENTS,
  seedLegalDocuments,
  type SeedLegalDocumentsResult,
} from './seed-legal-documents';
import {
  SEED_BANNERS,
  seedBanners,
  type SeedBannersResult,
} from './seed-banners';
import {
  STAGING_QA_UNIT_SLUGS,
  StagingQaContentConflictError,
  previewStagingQaContentInitialization,
  evaluateStagingQaContentReadiness,
  seedStagingQaContent,
  type StagingQaContentConflict,
  type StagingQaContentReadiness,
  type StagingQaInitializationReport,
  type StagingQaUnitInitializationStatus,
} from './staging-content';
import {
  assertStagingFingerprint,
  assertStagingTargetEnvironment,
} from './staging-target';
import { writeDatabaseOwnershipMarker } from './ownership-marker';

/**
 * Staging initialization provisions only the shared internal-QA base:
 * - exactly the two offline QA accounts (`dosen@example.com`,
 *   `mahasiswa@example.com`) with passwords injected at runtime through
 *   `STAGING_QA_LECTURER_PASSWORD` / `STAGING_QA_STUDENT_PASSWORD`;
 * - the shared Unit 2 / Unit 5 content from `seedStagingQaContent`;
 * - the committed Catch the Point and Language Boost audio, which publishes
 *   those activities;
 * - the bilingual legal documents owned by the QA Lecturer;
 * - the demonstration banners, only while `app.banners` is empty (`ADR-117`).
 *
 * It never creates practice history, assessment results, AI usage,
 * statistics or consent records, and never deletes non-QA accounts or QA
 * sessions. Existing compatible records and user edits are preserved.
 */

export interface StagingInitQaCredentialSnapshot {
  password: string | null;
}

export interface StagingInitQaProfileSnapshot {
  id: string;
  slug: string;
  role: string;
  status: string;
  preferredLocale: string | null;
  preferredTheme: string;
}

export interface StagingInitQaUserSnapshot {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  profile: StagingInitQaProfileSnapshot | null;
  credential: StagingInitQaCredentialSnapshot | null;
}

export interface StagingInitSnapshot {
  databaseComment: string | null;
  schemaReady: boolean;
  qaUsers: StagingInitQaUserSnapshot[];
  otherLecturers: Array<{ id: string; email: string; status: string }>;
  legalDocuments: Array<{
    documentId: string;
    locale: string;
    content: unknown;
  }>;
  unitSlugs: string[];
  practiceSessionCount: number;
  bannerCount: number;
}

export interface StagingInitStore {
  readSnapshot(): Promise<StagingInitSnapshot>;
  writeDatabaseMarker(marker: string): Promise<void>;
  createQaAccount(input: {
    account: StagingQaAccountDefinition;
    passwordHash: string;
    createdAt: Date;
  }): Promise<{ userId: string; profileId: string; slug: string }>;
  /** Optional read-only content preview backed by the shared initializer. */
  previewContent?(): Promise<StagingQaInitializationReport>;
  seedContent(input: { createdAt: Date; lecturerId: string }): Promise<
    StagingQaInitializationReport & {
      seededAudio?: StagingAudioSeedReport;
    }
  >;
  seedLegalDocuments(lecturerId: string): Promise<SeedLegalDocumentsResult>;
  seedBanners(lecturerId: string): Promise<SeedBannersResult>;
}

export type StagingInitCredentialState =
  | 'create'
  | 'created'
  | 'present'
  | 'mismatch-preserved'
  | 'missing'
  | 'conflict'
  | 'duplicate';

export interface StagingInitQaAccountReport {
  email: string;
  role: 'lecturer' | 'student';
  status: string;
  slug: string | null;
  credentialState: StagingInitCredentialState;
}

export interface StagingInitContentPreview {
  ok: boolean;
  conflicts: StagingQaContentConflict[];
  recovery: string[];
  readiness: StagingQaContentReadiness | null;
  units: StagingQaUnitInitializationStatus[] | null;
}

export interface StagingInitContentReadiness {
  ok: boolean;
  conflicts: StagingQaContentConflict[];
  readiness: StagingQaContentReadiness | null;
  units: {
    expected: readonly string[];
    present: string[];
    missing: string[];
    conflicts: string[];
  };
  legalDocuments: {
    expected: number;
    present: number;
    missing: number;
    editedPreserved: number;
  };
  scenarios: {
    expected: number;
    knownFromPreview: boolean;
    present: number | null;
    conversationPublished: number | null;
    activityDraft: number | null;
    vocabFocusDraft: number | null;
    activitiesPresent: number | null;
  };
  blockedApprovals: readonly BlockedApproval[];
  summary: string;
}

export interface StagingInitPlan {
  target: SeedProfileTarget;
  ownership: OwnershipResolution;
  qaAccounts: StagingInitQaAccountReport[];
  contentReadiness: StagingInitContentReadiness;
  securityWarnings: string[];
  inserts: Record<string, number>;
  updates: Record<string, number>;
  preserved: Record<string, number>;
  conflicts: string[];
  blockingConflicts: string[];
  executable: boolean;
  accountsToCreate: StagingQaAccountDefinition[];
  lecturerProfileId: string | null;
}

export interface StagingInitReport {
  mode: 'plan' | 'execute';
  status: 'planned' | 'executed';
  localRehearsal: boolean;
  profile: 'live';
  target: SeedProfileTarget;
  ownership: OwnershipResolution;
  planned: {
    inserts: Record<string, number>;
    updates: Record<string, number>;
    preserved: Record<string, number>;
    conflicts: string[];
  };
  qaAccounts: StagingInitQaAccountReport[];
  contentReadiness: StagingInitContentReadiness;
  securityWarnings: string[];
  validation: {
    passed: boolean;
    environment: 'passed';
    ownership: 'matched' | 'unowned';
    approvals: {
      status: 'blocked';
      items: readonly BlockedApproval[];
    };
  };
  blocked: string[];
  executable: boolean;
  markers?: {
    database: 'set' | 'preserved';
    storage: 'set' | 'preserved';
  };
  execution?: {
    accounts: {
      created: string[];
      preserved: string[];
      conflicts: string[];
    };
    legalDocuments: SeedLegalDocumentsResult;
    content: StagingQaInitializationReport;
    banners: SeedBannersResult;
  };
}

function refusalMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function baselineLegalDocuments(): Map<
  string,
  { documentId: string; locale: string; content: unknown; canonical: string }
> {
  return new Map(
    SEED_LEGAL_DOCUMENTS.map((spec) => [
      `${spec.documentId}:${spec.locale}`,
      {
        documentId: spec.documentId,
        locale: spec.locale,
        content: spec.content,
        canonical: canonicalJson(spec.content),
      },
    ]),
  );
}

function collectSecurityWarnings(
  passwords: Record<StagingQaAccountKey, string>,
): string[] {
  const weak = Object.values(passwords).some((password) =>
    isKnownWeakPassword(password),
  );
  return weak ? ['qa_passwords:known-weak-password-selected-owner-risk'] : [];
}

function normalizeContentPreview(
  input?: StagingQaInitializationReport | StagingInitContentPreview | null,
): StagingInitContentPreview | null {
  if (!input) return null;
  return {
    ok: input.ok,
    conflicts: input.conflicts ?? [],
    recovery: input.recovery ?? [],
    readiness: input.readiness ?? null,
    units: input.units ?? null,
  };
}

async function loadContentPreview(
  previewContent?: () => Promise<StagingQaInitializationReport>,
): Promise<StagingInitContentPreview | null> {
  if (!previewContent) return null;
  try {
    return normalizeContentPreview(await previewContent());
  } catch (error) {
    if (error instanceof StagingQaContentConflictError) {
      return {
        ok: false,
        conflicts: error.conflicts,
        recovery: [error.recovery],
        readiness: null,
        units: null,
      };
    }
    throw new SeedProfileRefusal(
      `Staging QA content preview failed: ${refusalMessage(error)}`,
    );
  }
}

function formatContentConflict(conflict: StagingQaContentConflict): string {
  const scope = [
    conflict.unitSlug,
    conflict.scenarioSlug,
    conflict.activityType,
  ]
    .filter(Boolean)
    .join('/');
  return `content:${scope}:${conflict.code}:${conflict.path}:${conflict.message}`;
}

function buildContentReadiness(input: {
  presentUnits: string[];
  missingUnits: string[];
  conflictUnits: string[];
  legal: {
    expected: number;
    present: number;
    missing: number;
    editedPreserved: number;
  };
  preview: StagingInitContentPreview | null;
}): StagingInitContentReadiness {
  const { presentUnits, missingUnits, conflictUnits, legal, preview } = input;
  const expectedScenarios = SEED_UNITS.reduce(
    (total, unit) => total + unit.scenarios.length,
    0,
  );
  const inventory = preview?.readiness?.inventory ?? null;
  const scenarios = {
    expected: inventory?.expected?.scenarios ?? expectedScenarios,
    knownFromPreview: inventory !== null,
    present: inventory ? inventory.scenarios : null,
    conversationPublished: inventory ? inventory.publishedConversations : null,
    activityDraft: inventory ? inventory.draftCatchThePointBanks : null,
    vocabFocusDraft: inventory ? inventory.draftVocabFocusPools : null,
    activitiesPresent: inventory ? inventory.activities : null,
  };
  const conflicts = preview ? [...preview.conflicts] : [];
  const scenarioSummary =
    scenarios.present === null
      ? 'scenario counts not evaluated'
      : `${scenarios.present}/${scenarios.expected} scenarios present (${scenarios.conversationPublished ?? 0} conversation published)`;
  const conflictSummary =
    conflicts.length > 0 ? `; ${conflicts.length} content conflict(s)` : '';
  return {
    ok: preview ? preview.ok && conflicts.length === 0 : true,
    conflicts,
    readiness: preview?.readiness ?? null,
    units: {
      expected: [...STAGING_QA_UNIT_SLUGS],
      present: presentUnits,
      missing: missingUnits,
      conflicts: conflictUnits,
    },
    legalDocuments: legal,
    scenarios,
    blockedApprovals: LIVE_UNRESOLVED_APPROVALS,
    summary: `Units ${presentUnits.length}/${STAGING_QA_UNIT_SLUGS.length} present; ${scenarioSummary}; legal documents ${legal.present}/${legal.expected} present; blocked approvals: ${LIVE_UNRESOLVED_APPROVALS.map((item) => item.id).join(', ')}${conflictSummary}.`,
  };
}

/**
 * Pure-ish planning step for staging initialization. It verifies injected
 * credential matches but never includes any password or hash in its return.
 */
export async function buildStagingInitPlan(input: {
  snapshot: StagingInitSnapshot;
  passwords: Record<StagingQaAccountKey, string>;
  target: SeedProfileTarget;
  ownership: OwnershipResolution;
  contentPreview?:
    StagingQaInitializationReport | StagingInitContentPreview | null;
}): Promise<StagingInitPlan> {
  const { snapshot, passwords, target, ownership } = input;
  const contentPreview = normalizeContentPreview(input.contentPreview ?? null);
  const inserts: Record<string, number> = {};
  const preserved: Record<string, number> = {};
  const conflicts: string[] = [];
  const blockingConflicts: string[] = [];
  const accountsToCreate: StagingQaAccountDefinition[] = [];
  const qaAccounts: StagingInitQaAccountReport[] = [];
  const securityWarnings = collectSecurityWarnings(passwords);
  let lecturerProfileId: string | null = null;

  preserved.practice_sessions = snapshot.practiceSessionCount;
  preserved.banners = snapshot.bannerCount;
  if (snapshot.bannerCount === 0) inserts.banners = SEED_BANNERS.length;

  for (const definition of STAGING_QA_ACCOUNTS) {
    const matching = snapshot.qaUsers.filter(
      (user) => user.email.toLowerCase() === definition.email.toLowerCase(),
    );
    if (matching.length === 0) {
      if (
        definition.role === 'lecturer' &&
        snapshot.otherLecturers.length > 0
      ) {
        const conflict = `qa_accounts:${definition.email}:existing-other-lecturer`;
        conflicts.push(conflict);
        blockingConflicts.push(conflict);
        qaAccounts.push({
          email: definition.email,
          role: definition.role,
          status: 'missing',
          slug: null,
          credentialState: 'conflict',
        });
      } else {
        inserts.qa_accounts = (inserts.qa_accounts ?? 0) + 1;
        accountsToCreate.push(definition);
        qaAccounts.push({
          email: definition.email,
          role: definition.role,
          status: definition.status,
          slug: null,
          credentialState: 'create',
        });
      }
      continue;
    }
    if (matching.length > 1) {
      const conflict = `qa_accounts:${definition.email}:duplicate-identity`;
      conflicts.push(conflict);
      blockingConflicts.push(conflict);
      qaAccounts.push({
        email: definition.email,
        role: definition.role,
        status: matching[0]?.profile?.status ?? 'missing',
        slug: matching[0]?.profile?.slug ?? null,
        credentialState: 'duplicate',
      });
      continue;
    }
    const user = matching[0]!;
    const profile = user.profile;
    const accountBlocking: string[] = [];
    if (!profile) {
      accountBlocking.push('profile-missing');
    } else {
      if (profile.role !== definition.role) {
        accountBlocking.push('role-conflict');
      }
      if (profile.status !== 'active') {
        accountBlocking.push('status-conflict');
      }
    }
    let credentialState: StagingInitCredentialState = 'missing';
    if (!user.credential || !user.credential.password) {
      accountBlocking.push('credential-missing');
    } else {
      const matches = await verifyPassword({
        hash: user.credential.password,
        password: passwords[definition.key],
      }).catch(() => false);
      if (matches) {
        credentialState = 'present';
      } else {
        credentialState = 'mismatch-preserved';
        conflicts.push(
          `qa_accounts:${definition.email}:credential-mismatch-preserved`,
        );
      }
    }
    if (user.email !== definition.email) {
      conflicts.push(
        `qa_accounts:${definition.email}:email-case-conflict-preserved`,
      );
    }
    if (user.name !== definition.name) {
      conflicts.push(`qa_accounts:${definition.email}:name-modified-preserved`);
    }
    if (user.emailVerified !== definition.emailVerified) {
      conflicts.push(
        `qa_accounts:${definition.email}:email-verification-conflict-preserved`,
      );
    }
    if (profile && profile.preferredLocale !== definition.preferredLocale) {
      conflicts.push(
        `qa_accounts:${definition.email}:locale-modified-preserved`,
      );
    }
    if (profile && profile.preferredTheme !== definition.preferredTheme) {
      conflicts.push(
        `qa_accounts:${definition.email}:theme-modified-preserved`,
      );
    }
    if (accountBlocking.length > 0) {
      for (const code of accountBlocking) {
        const conflict = `qa_accounts:${definition.email}:${code}`;
        conflicts.push(conflict);
        blockingConflicts.push(conflict);
      }
      qaAccounts.push({
        email: definition.email,
        role: definition.role,
        status: profile?.status ?? 'missing',
        slug: profile?.slug ?? null,
        credentialState: accountBlocking.includes('credential-missing')
          ? 'missing'
          : credentialState,
      });
      continue;
    }
    preserved.qa_accounts = (preserved.qa_accounts ?? 0) + 1;
    if (definition.role === 'lecturer') {
      lecturerProfileId = profile!.id;
    }
    qaAccounts.push({
      email: definition.email,
      role: definition.role,
      status: profile!.status,
      slug: profile!.slug,
      credentialState,
    });
  }

  if (inserts.qa_accounts === undefined) delete inserts.qa_accounts;
  if (preserved.qa_accounts === undefined) delete preserved.qa_accounts;

  const baselineLegal = baselineLegalDocuments();
  const existingLegal = new Map(
    snapshot.legalDocuments.map((row) => [
      `${row.documentId}:${row.locale}`,
      row.content,
    ]),
  );
  let missingLegal = 0;
  let presentLegal = 0;
  let editedLegalPreserved = 0;
  for (const [key, baseline] of baselineLegal) {
    if (!existingLegal.has(key)) {
      missingLegal += 1;
      continue;
    }
    presentLegal += 1;
    if (canonicalJson(existingLegal.get(key)) !== baseline.canonical) {
      editedLegalPreserved += 1;
      conflicts.push(
        `legal_documents:${baseline.documentId}:${baseline.locale}:edited-preserved`,
      );
    }
  }
  if (missingLegal > 0) inserts.legal_documents = missingLegal;
  if (presentLegal > 0) preserved.legal_documents = presentLegal;

  const unitSet = new Set(snapshot.unitSlugs);
  const previewReadinessUnits = contentPreview?.readiness?.units ?? null;
  const previewUnitStatuses = contentPreview?.units ?? null;
  let presentUnits = STAGING_QA_UNIT_SLUGS.filter((slug) => unitSet.has(slug));
  let missingUnits = STAGING_QA_UNIT_SLUGS.filter((slug) => !unitSet.has(slug));
  let previewCreates: number | null = null;
  let previewPreserves: number | null = null;
  if (previewUnitStatuses) {
    presentUnits = STAGING_QA_UNIT_SLUGS.filter((slug) =>
      previewUnitStatuses.some(
        (unit) => unit.unitSlug === slug && unit.action !== 'create',
      ),
    );
    missingUnits = STAGING_QA_UNIT_SLUGS.filter(
      (slug) => !presentUnits.includes(slug),
    );
    previewCreates = previewUnitStatuses.filter(
      (unit) => unit.action === 'create',
    ).length;
    previewPreserves = previewUnitStatuses.filter(
      (unit) => unit.action === 'preserve',
    ).length;
  } else if (previewReadinessUnits) {
    presentUnits = STAGING_QA_UNIT_SLUGS.filter((slug) =>
      previewReadinessUnits.some(
        (unit) => unit.unitSlug === slug && unit.present,
      ),
    );
    missingUnits = STAGING_QA_UNIT_SLUGS.filter(
      (slug) => !presentUnits.includes(slug),
    );
  }
  const previewConflicts = contentPreview?.conflicts ?? [];
  const conflictUnitSlugs = [
    ...new Set([
      ...previewConflicts.map((conflict) => conflict.unitSlug),
      ...(previewUnitStatuses ?? [])
        .filter((unit) => unit.action === 'conflict')
        .map((unit) => unit.unitSlug),
      ...(previewReadinessUnits ?? [])
        .filter(
          (unit) =>
            unit.errors.length > 0 || unit.existingReadinessIssues.length > 0,
        )
        .map((unit) => unit.unitSlug),
    ]),
  ];
  for (const conflict of previewConflicts) {
    const formatted = formatContentConflict(conflict);
    if (!conflicts.includes(formatted)) {
      conflicts.push(formatted);
      blockingConflicts.push(formatted);
    }
  }
  if (contentPreview && !contentPreview.ok && previewConflicts.length === 0) {
    const fallbackConflict = 'content:preview:not-ok';
    conflicts.push(fallbackConflict);
    blockingConflicts.push(fallbackConflict);
  }
  const insertUnits = previewCreates ?? missingUnits.length;
  const preserveUnits =
    previewPreserves ?? (previewUnitStatuses ? 0 : presentUnits.length);
  if (insertUnits > 0) inserts.learning_units = insertUnits;
  if (preserveUnits > 0) preserved.learning_units = preserveUnits;

  const contentReadiness = buildContentReadiness({
    presentUnits,
    missingUnits,
    conflictUnits: conflictUnitSlugs,
    legal: {
      expected: baselineLegal.size,
      present: presentLegal,
      missing: missingLegal,
      editedPreserved: editedLegalPreserved,
    },
    preview: contentPreview,
  });

  return {
    target,
    ownership,
    qaAccounts,
    contentReadiness,
    securityWarnings,
    inserts,
    updates: {},
    preserved,
    conflicts,
    blockingConflicts,
    executable: blockingConflicts.length === 0,
    accountsToCreate,
    lecturerProfileId,
  };
}

function buildExecutedContentReadiness(input: {
  plan: StagingInitPlan;
  content: StagingQaInitializationReport;
  legal: SeedLegalDocumentsResult;
}): StagingInitContentReadiness {
  const readiness = input.content.readiness ?? null;
  const expectedUnits = [...STAGING_QA_UNIT_SLUGS];
  const seededUnits = input.content.seededUnits ?? [];
  const presentFromReadiness = readiness
    ? expectedUnits.filter((slug) =>
        readiness.units.some((unit) => unit.unitSlug === slug && unit.present),
      )
    : null;
  const presentUnits =
    presentFromReadiness ??
    expectedUnits.filter(
      (slug) =>
        input.plan.contentReadiness.units.present.includes(slug) ||
        seededUnits.includes(slug),
    );
  const missingUnits = expectedUnits.filter(
    (slug) => !presentUnits.includes(slug),
  );
  const conflicts = input.content.conflicts ?? [];
  const expectedLegal = input.plan.contentReadiness.legalDocuments.expected;
  const finalLegal = input.legal.created + input.legal.existing;
  return buildContentReadiness({
    presentUnits,
    missingUnits,
    conflictUnits: [...new Set(conflicts.map((conflict) => conflict.unitSlug))],
    legal: {
      expected: expectedLegal,
      present: Math.min(expectedLegal, finalLegal),
      missing: Math.max(0, expectedLegal - finalLegal),
      editedPreserved:
        input.plan.contentReadiness.legalDocuments.editedPreserved,
    },
    preview: {
      ok: input.content.ok ?? input.plan.contentReadiness.ok,
      conflicts,
      recovery: input.content.recovery ?? [],
      readiness,
      units: input.content.units ?? null,
    },
  });
}

async function inspectWithTarget(input: {
  target: SeedProfileTarget;
  env: SeedEnvironment;
  snapshot: StagingInitSnapshot;
  bucketMarker: string | null;
  previewContent?: () => Promise<StagingQaInitializationReport>;
}): Promise<StagingInitPlan> {
  const { target, env, snapshot, bucketMarker } = input;
  if (!snapshot.schemaReady) {
    throw new SeedProfileRefusal(
      'Database schema is not initialized; apply migrations before staging initialization',
    );
  }
  const ownership = resolveOwnership(
    snapshot.databaseComment,
    bucketMarker,
    'live',
  );
  let passwords: Record<StagingQaAccountKey, string>;
  try {
    passwords = resolveStagingQaPasswords(env);
  } catch (error) {
    throw new SeedProfileRefusal(refusalMessage(error));
  }
  const contentPreview = await loadContentPreview(input.previewContent);
  return buildStagingInitPlan({
    snapshot,
    passwords,
    target,
    ownership,
    contentPreview,
  });
}

export async function inspectStagingInit(input: {
  env: SeedEnvironment;
  snapshot: StagingInitSnapshot;
  bucketMarker: string | null;
  localRehearsal?: boolean;
  confirmFingerprint?: string;
  requireFingerprint?: boolean;
  previewContent?: () => Promise<StagingQaInitializationReport>;
}): Promise<StagingInitPlan> {
  const target = assertStagingTargetEnvironment(input.env, {
    localRehearsal: input.localRehearsal,
  });
  assertStagingFingerprint(
    target,
    input.confirmFingerprint,
    input.requireFingerprint === true,
  );
  return inspectWithTarget({
    target,
    env: input.env,
    snapshot: input.snapshot,
    bucketMarker: input.bucketMarker,
    previewContent: input.previewContent,
  });
}

function buildStagingInitReport(input: {
  mode: 'plan' | 'execute';
  plan: StagingInitPlan;
  localRehearsal: boolean;
  qaAccounts?: StagingInitQaAccountReport[];
  contentReadiness?: StagingInitContentReadiness;
  markers?: StagingInitReport['markers'];
  execution?: StagingInitReport['execution'];
}): StagingInitReport {
  const {
    mode,
    plan,
    localRehearsal,
    qaAccounts,
    contentReadiness,
    markers,
    execution,
  } = input;
  const blocked = LIVE_UNRESOLVED_APPROVALS.map(
    (item) => `${item.id}: ${item.reason}`,
  );
  return {
    mode,
    status: mode === 'plan' ? 'planned' : 'executed',
    localRehearsal,
    profile: 'live',
    target: plan.target,
    ownership: plan.ownership,
    planned: {
      inserts: plan.inserts,
      updates: plan.updates,
      preserved: plan.preserved,
      conflicts: plan.conflicts,
    },
    qaAccounts: qaAccounts ?? plan.qaAccounts,
    contentReadiness: contentReadiness ?? plan.contentReadiness,
    securityWarnings: plan.securityWarnings,
    validation: {
      passed: plan.executable,
      environment: 'passed',
      ownership: plan.ownership.status === 'owned' ? 'matched' : 'unowned',
      approvals: {
        status: 'blocked',
        items: LIVE_UNRESOLVED_APPROVALS,
      },
    },
    blocked,
    executable: plan.executable,
    ...(markers ? { markers } : {}),
    ...(execution ? { execution } : {}),
  };
}

export interface RunStagingInitInput {
  env: SeedEnvironment;
  execute: boolean;
  localRehearsal?: boolean;
  confirmFingerprint?: string;
  now?: Date;
  deps: {
    store: StagingInitStore;
    bucket: SeedProfileBucket;
    hashPassword?: (password: string) => Promise<string>;
    previewContent?: () => Promise<StagingQaInitializationReport>;
  };
}

export async function runStagingInit(
  input: RunStagingInitInput,
): Promise<StagingInitReport> {
  const { env, execute } = input;
  const target = assertStagingTargetEnvironment(env, {
    localRehearsal: input.localRehearsal,
  });
  assertStagingFingerprint(target, input.confirmFingerprint, execute);
  const snapshot = await input.deps.store.readSnapshot();
  const bucketMarker = await input.deps.bucket.readMarker();
  const store = input.deps.store;
  const previewContent =
    input.deps.previewContent ??
    (store.previewContent ? store.previewContent.bind(store) : undefined);
  const plan = await inspectWithTarget({
    target,
    env,
    snapshot,
    bucketMarker,
    previewContent,
  });
  if (!execute) {
    return buildStagingInitReport({
      mode: 'plan',
      plan,
      localRehearsal: input.localRehearsal === true,
    });
  }
  if (!plan.executable) {
    throw new SeedProfileRefusal(
      `Staging initialization refused: ${plan.blockingConflicts.join('; ')}`,
    );
  }

  const markers = {
    database: 'preserved' as 'set' | 'preserved',
    storage: 'preserved' as 'set' | 'preserved',
  };
  if (plan.ownership.status === 'unowned') {
    await input.deps.bucket.writeMarker(formatStorageOwnershipMarker('live'));
    markers.storage = 'set';
    await input.deps.store.writeDatabaseMarker(
      formatDatabaseOwnershipMarker('live'),
    );
    markers.database = 'set';
  }

  let passwords: Record<StagingQaAccountKey, string>;
  try {
    passwords = resolveStagingQaPasswords(env);
  } catch (error) {
    throw new SeedProfileRefusal(refusalMessage(error));
  }
  const createdAt = input.now ?? new Date();
  const hash = input.deps.hashPassword ?? hashPassword;
  const qaAccounts = plan.qaAccounts.map((account) => ({ ...account }));
  const created: string[] = [];
  const preservedAccounts = plan.qaAccounts
    .filter(
      (account) =>
        account.credentialState === 'present' ||
        account.credentialState === 'mismatch-preserved',
    )
    .map((account) => account.email);
  let lecturerProfileId = plan.lecturerProfileId;
  for (const definition of plan.accountsToCreate) {
    const passwordHash = await hash(passwords[definition.key]);
    const createdAccount = await input.deps.store.createQaAccount({
      account: definition,
      passwordHash,
      createdAt,
    });
    created.push(definition.email);
    if (definition.role === 'lecturer') {
      lecturerProfileId = createdAccount.profileId;
    }
    const report = qaAccounts.find(
      (account) => account.email === definition.email,
    );
    if (report) {
      report.slug = createdAccount.slug;
      report.credentialState = 'created';
      report.status = definition.status;
    }
  }
  if (!lecturerProfileId) {
    throw new SeedProfileRefusal(
      'Staging initialization requires the QA Lecturer profile',
    );
  }
  const legalDocuments =
    await input.deps.store.seedLegalDocuments(lecturerProfileId);
  const content = await input.deps.store.seedContent({
    createdAt,
    lecturerId: lecturerProfileId,
  });
  const banners = await input.deps.store.seedBanners(lecturerProfileId);
  const contentReadiness = buildExecutedContentReadiness({
    plan,
    content,
    legal: legalDocuments,
  });
  return buildStagingInitReport({
    mode: 'execute',
    plan,
    localRehearsal: input.localRehearsal === true,
    qaAccounts,
    contentReadiness,
    markers,
    execution: {
      accounts: {
        created,
        preserved: preservedAccounts,
        conflicts: plan.conflicts,
      },
      legalDocuments,
      content,
      banners,
    },
  });
}

export function createStagingInitStore(
  client: DatabaseClient,
): StagingInitStore {
  return {
    async readSnapshot() {
      const [commentRow] = await client.sql<
        { comment: string | null }[]
      >`SELECT shobj_description(oid, 'pg_database') AS comment
          FROM pg_database
         WHERE datname = current_database()`;
      const databaseComment = commentRow?.comment ?? null;
      const [schemaRow] = await client.sql<{ ready: boolean }[]>`
        SELECT to_regclass('app.users') IS NOT NULL AS ready
      `;
      if (!schemaRow?.ready) {
        return {
          databaseComment,
          schemaReady: false,
          qaUsers: [],
          otherLecturers: [],
          legalDocuments: [],
          unitSlugs: [],
          practiceSessionCount: 0,
          bannerCount: 0,
        };
      }
      const db = client.db;
      const qaEmails = STAGING_QA_ACCOUNTS.map((account) =>
        account.email.toLowerCase(),
      );
      const userRows = await db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          emailVerified: users.emailVerified,
        })
        .from(users)
        .where(
          or(
            ...qaEmails.map(
              (email) => drizzleSql`lower(${users.email}) = ${email}`,
            ),
          ),
        );
      const userIds = userRows.map((row) => row.id);
      const credentialRows =
        userIds.length > 0
          ? await db
              .select({
                userId: accounts.userId,
                password: accounts.password,
              })
              .from(accounts)
              .where(
                and(
                  inArray(accounts.userId, userIds),
                  eq(accounts.providerId, 'credential'),
                ),
              )
          : [];
      const profileRows =
        userIds.length > 0
          ? await db
              .select({
                authUserId: userProfiles.authUserId,
                id: userProfiles.id,
                slug: userProfiles.slug,
                role: userProfiles.role,
                status: userProfiles.status,
                preferredLocale: userProfiles.preferredLocale,
                preferredTheme: userProfiles.preferredTheme,
              })
              .from(userProfiles)
              .where(inArray(userProfiles.authUserId, userIds))
          : [];
      const credentialByUser = new Map(
        credentialRows.map((row) => [row.userId, row.password]),
      );
      const profileByUser = new Map(
        profileRows
          .filter((row) => row.authUserId !== null)
          .map((row) => [row.authUserId!, row]),
      );
      const lecturerRows = await db
        .select({
          id: userProfiles.id,
          email: users.email,
          status: userProfiles.status,
        })
        .from(userProfiles)
        .innerJoin(users, eq(users.id, userProfiles.authUserId))
        .where(eq(userProfiles.role, 'lecturer'));
      const legalRows = await db
        .select({
          documentId: legalDocuments.documentId,
          locale: legalDocuments.locale,
          content: legalDocuments.content,
        })
        .from(legalDocuments);
      const unitRows = await db
        .select({ slug: learningUnits.slug })
        .from(learningUnits);
      const [practiceRow] = await client.sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM app.practice_sessions
      `;
      const [bannerRow] = await client.sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM app.banners
      `;
      return {
        databaseComment,
        schemaReady: true,
        qaUsers: userRows.map((row) => {
          const profile = profileByUser.get(row.id) ?? null;
          return {
            id: row.id,
            email: row.email,
            name: row.name,
            emailVerified: row.emailVerified,
            profile: profile
              ? {
                  id: profile.id,
                  slug: profile.slug,
                  role: profile.role,
                  status: profile.status,
                  preferredLocale: profile.preferredLocale,
                  preferredTheme: profile.preferredTheme,
                }
              : null,
            credential: credentialByUser.has(row.id)
              ? { password: credentialByUser.get(row.id) ?? null }
              : null,
          };
        }),
        otherLecturers: lecturerRows.filter(
          (row) => !qaEmails.includes(row.email.toLowerCase()),
        ),
        legalDocuments: legalRows,
        unitSlugs: unitRows.map((row) => row.slug),
        practiceSessionCount: Number(practiceRow?.count ?? 0),
        bannerCount: Number(bannerRow?.count ?? 0),
      };
    },
    async writeDatabaseMarker(marker) {
      await writeDatabaseOwnershipMarker(client, marker);
    },
    async createQaAccount({ account, passwordHash, createdAt }) {
      const userId = Bun.randomUUIDv7();
      const profileId = Bun.randomUUIDv7();
      const slug = `usr-${crypto.randomUUID().replaceAll('-', '')}`;
      await client.db.transaction(async (tx) => {
        await tx.insert(users).values({
          id: userId,
          name: account.name,
          email: account.email,
          emailVerified: account.emailVerified,
          createdAt,
          updatedAt: createdAt,
        });
        await tx.insert(accounts).values({
          id: Bun.randomUUIDv7(),
          accountId: userId,
          providerId: 'credential',
          userId,
          password: passwordHash,
          createdAt,
          updatedAt: createdAt,
        });
        await tx.insert(userProfiles).values({
          id: profileId,
          authUserId: userId,
          slug,
          role: account.role,
          status: account.status,
          preferredLocale: account.preferredLocale,
          preferredTheme: account.preferredTheme,
          statusChangedAt: createdAt,
          createdAt,
          updatedAt: createdAt,
        });
      });
      return { userId, profileId, slug };
    },
    async previewContent() {
      return previewStagingQaContentInitialization(client.db);
    },
    async seedContent({ createdAt, lecturerId }) {
      const report = await seedStagingQaContent(client.db, { createdAt });
      const seededAudio = await seedStagingAudio({
        db: client.db,
        storage: getAssetStorage(),
        reviewerId: lecturerId,
        now: createdAt,
      });
      const readiness = await evaluateStagingQaContentReadiness(client.db);
      return { ...report, ok: readiness.ready, readiness, seededAudio };
    },
    async seedLegalDocuments(lecturerId) {
      return seedLegalDocuments(client.db, lecturerId);
    },
    async seedBanners(lecturerId) {
      return seedBanners({
        db: client.db,
        storage: getAssetStorage(),
        lecturerId,
      });
    },
  };
}

export interface StagingInitCliOptions {
  execute: boolean;
  localRehearsal: boolean;
  confirmFingerprint?: string;
}

const STAGING_INIT_USAGE =
  'Usage: bun scripts/database/staging-init.ts [--plan|--execute] [--local-rehearsal] [--confirm-fingerprint <24hex>]';

export function parseStagingInitArgs(
  argv: readonly string[],
): StagingInitCliOptions {
  let execute = false;
  let plan = false;
  let localRehearsal = false;
  let confirmFingerprint: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    if (arg === '--execute') {
      execute = true;
    } else if (arg === '--plan') {
      plan = true;
    } else if (arg === '--local-rehearsal') {
      localRehearsal = true;
    } else if (
      arg === '--confirm-fingerprint' ||
      arg.startsWith('--confirm-fingerprint=')
    ) {
      const value =
        arg === '--confirm-fingerprint'
          ? argv[++index]
          : arg.slice('--confirm-fingerprint='.length);
      if (!value) {
        throw new Error(
          `Missing --confirm-fingerprint value\n${STAGING_INIT_USAGE}`,
        );
      }
      confirmFingerprint = value;
    } else if (arg === '--help' || arg === '-h') {
      throw new Error(STAGING_INIT_USAGE);
    } else {
      throw new Error(`Unknown argument: ${arg}\n${STAGING_INIT_USAGE}`);
    }
  }
  if (execute && plan) {
    throw new Error(`Choose either --plan or --execute\n${STAGING_INIT_USAGE}`);
  }
  return { execute, localRehearsal, confirmFingerprint };
}

if (import.meta.main) {
  let client: DatabaseClient | null = null;
  try {
    const options = parseStagingInitArgs(Bun.argv.slice(2));
    const env = process.env;
    const target = assertStagingTargetEnvironment(env, {
      localRehearsal: options.localRehearsal,
    });
    assertStagingFingerprint(
      target,
      options.confirmFingerprint,
      options.execute,
    );
    client = createDatabaseClient(env.DATABASE_URL!);
    const store = createStagingInitStore(client);
    const storage = getAssetStorage();
    const bucket = createAssetStorageMarkerBucket(storage);
    const report = await runStagingInit({
      env,
      execute: options.execute,
      localRehearsal: options.localRehearsal,
      confirmFingerprint: options.confirmFingerprint,
      deps: { store, bucket },
    });
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'Staging initialization failed',
    );
    process.exitCode = 1;
  } finally {
    if (client) await client.close();
  }
}
