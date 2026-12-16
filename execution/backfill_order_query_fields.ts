import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { FieldPath } from 'firebase-admin/firestore';
import { getAdminFirestore } from '../src/firebase/server-init';
import { getOrderFulfillmentStage } from '../src/lib/order-workflow';
import { deriveOrderQueryFields } from '../src/lib/order-query-fields';
import type { Order } from '../src/lib/types';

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
  const commit = options?.commit ?? process.argv.includes('--commit');
  const batchSize = options?.batchSize ?? 100;
  const firestore = getAdminFirestore();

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

  return summary;
}

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const value = (prefix: string) => args.find(arg => arg.startsWith(prefix))?.slice(prefix.length);

async function main() {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const expectedProject = value('--project=');
  const backupPath = value('--backup=');
  const after = value('--after=');
  const db = getAdminFirestore();

  if (!projectId || expectedProject !== projectId) {
    throw new Error('Pass --project=<configured project> to identify the target.');
  }
  if (apply) {
    if (!backupPath) throw new Error('--apply requires --backup=<completed private export manifest>.');
    const backup = JSON.parse(await readFile(backupPath, 'utf8')) as Record<string, unknown>;
    const backupAge = Date.now() - Date.parse(String(backup.completedAt));
    if (
      backup.projectId !== projectId ||
      backup.completed !== true ||
      backup.private !== true ||
      !Number.isFinite(backupAge) ||
      backupAge < 0 ||
      backupAge > 86_400_000 ||
      typeof backup.backupUri !== 'string' ||
      !backup.backupUri.startsWith(`gs://${projectId}-private-backups/backups/`)
    ) {
      throw new Error('Backup manifest must be completed, private, and match this project.');
    }
  }

  let scanned = 0;
  let pending = 0;
  let updated = 0;
  let active = 0;
  let archived = 0;
  let cursor = after || '';

  while (true) {
    let query = db.collection('orders').orderBy(FieldPath.documentId()).limit(100);
    if (cursor) query = query.startAfter(cursor);
    const page = await query.get();
    if (page.empty) break;

    for (const document of page.docs) {
      cursor = document.id;
      scanned++;
      const data = document.data();
      const expectedIsArchived = Boolean(data.isArchived);
      const expectedQueueStage = data.status === 'cancelled' ? 'cancelled' : getOrderFulfillmentStage(data as Order);

      if (expectedIsArchived) archived++;
      else active++;

      if (data.isArchived === expectedIsArchived && data.queueStage === expectedQueueStage) {
        continue;
      }

      pending++;
      if (apply) {
        await db.runTransaction(async transaction => {
          const fresh = await transaction.get(document.ref);
          if (!fresh.exists) return;
          const freshData = fresh.data() || {};
          const isArchived = Boolean(freshData.isArchived);
          const queueStage = freshData.status === 'cancelled' ? 'cancelled' : getOrderFulfillmentStage(freshData as Order);
          transaction.update(document.ref, { isArchived, queueStage });
        });
        updated++;
      }
    }

    console.log(JSON.stringify({ checkpoint: cursor, scanned, active, archived, pending, updated }));
    if (page.size < 100) break;
  }

  console.log(JSON.stringify({ complete: true, scanned, active, archived, pending, updated, mode: apply ? 'apply' : 'dry-run' }));
}

if (process.argv[1]?.endsWith('backfill_order_query_fields.ts')) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
