/**
 * Idempotent, resumable backfill script for order database query fields.
 * Materializes `holdExpiresAt`, `queueStage`, `isArchived`, and `querySchemaVersion: 1`.
 *
 * Usage:
 *   npx tsx execution/backfill_order_query_fields.ts            # Dry run (default)
 *   npx tsx execution/backfill_order_query_fields.ts --commit  # Apply changes
 */
import { initializeApp as initializeAdmin, getApps } from 'firebase-admin/app';
import { getFirestore, FieldPath } from 'firebase-admin/firestore';
import { deriveOrderQueryFields } from '../src/lib/order-query-fields';
import type { Order } from '../src/lib/types';

const isCommit = process.argv.includes('--commit');
const isDryRun = !isCommit;

const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || 'demo-buildbot-qr';

if (getApps().length === 0) {
  initializeAdmin({ projectId });
}

const firestore = getFirestore();

export interface BackfillSummary {
  totalScanned: number;
  alreadyNormalized: number;
  needsUpdate: number;
  updated: number;
  eligibleHolds: number;
  malformedTimestamps: string[];
}

export async function runOrderQueryFieldsBackfill(options?: {
  commit?: boolean;
  batchSize?: number;
}): Promise<BackfillSummary> {
  const commit = options?.commit ?? isCommit;
  const batchSize = options?.batchSize ?? 100;

  console.log(`[Backfill] Starting order query fields backfill (mode: ${commit ? 'COMMIT' : 'DRY RUN'})...`);
  console.log(`[Backfill] Target project: ${projectId}`);

  const summary: BackfillSummary = {
    totalScanned: 0,
    alreadyNormalized: 0,
    needsUpdate: 0,
    updated: 0,
    eligibleHolds: 0,
    malformedTimestamps: [],
  };

  let lastDocId: string | null = null;

  while (true) {
    let query = firestore
      .collection('orders')
      .orderBy(FieldPath.documentId(), 'asc')
      .limit(batchSize);

    if (lastDocId) {
      query = query.startAfter(lastDocId);
    }

    const snap = await query.get();
    if (snap.empty) break;

    summary.totalScanned += snap.size;
    lastDocId = snap.docs[snap.docs.length - 1].id;

    const batch = firestore.batch();
    let batchOperations = 0;

    for (const docSnap of snap.docs) {
      const data = docSnap.data() as Order;

      // Check if already normalized with schema version 1
      if (
        data.querySchemaVersion === 1 &&
        data.holdExpiresAt !== undefined &&
        data.queueStage !== undefined &&
        typeof data.isArchived === 'boolean'
      ) {
        summary.alreadyNormalized += 1;
        if (data.holdExpiresAt !== null) summary.eligibleHolds += 1;
        continue;
      }

      summary.needsUpdate += 1;

      // Compute authoritative query fields
      const queryFields = deriveOrderQueryFields(data);

      if (queryFields.holdExpiresAt !== null) {
        summary.eligibleHolds += 1;
      }

      if (!data.createdAt) {
        summary.malformedTimestamps.push(docSnap.id);
      }

      if (commit) {
        batch.update(docSnap.ref, {
          holdExpiresAt: queryFields.holdExpiresAt,
          queueStage: queryFields.queueStage,
          isArchived: queryFields.isArchived,
          querySchemaVersion: 1,
        });
        batchOperations += 1;
      }
    }

    if (commit && batchOperations > 0) {
      await batch.commit();
      summary.updated += batchOperations;
    }

    if (snap.size < batchSize) break;
  }

  console.log('[Backfill] Run completed:');
  console.log(`  - Total orders scanned: ${summary.totalScanned}`);
  console.log(`  - Already normalized: ${summary.alreadyNormalized}`);
  console.log(`  - Needed update: ${summary.needsUpdate}`);
  console.log(`  - Updated in database: ${summary.updated}`);
  console.log(`  - Active online holds: ${summary.eligibleHolds}`);
  if (summary.malformedTimestamps.length > 0) {
    console.warn(`  - Malformed timestamps detected (${summary.malformedTimestamps.length}):`, summary.malformedTimestamps);
  }

  return summary;
}

// Direct execution guard
if (process.argv[1]?.endsWith('backfill_order_query_fields.ts')) {
  runOrderQueryFieldsBackfill()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Backfill] Failed:', err);
      process.exit(1);
    });
}

