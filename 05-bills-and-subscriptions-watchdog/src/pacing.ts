/**
 * Gmail pacing for the bills watchdog.
 * The Grok Bot routine opens mail through its Gmail connector.
 * This module only decides batch size, spacing, the per-run cap,
 * the reviewed-id list, and when a run must stop.
 */

export const BATCH_SIZE = 10;
export const BATCH_GAP_MS = 20_000;
export const RUN_CAP = 60;

export interface ReviewedState {
  reviewedMessageIds: string[];
  updatedAt: string;
}

export interface FailureNotice {
  step: string;
  error: string;
}

export interface ReviewOptions {
  candidateIds: readonly string[];
  state: ReviewedState;
  openBatch: (ids: readonly string[]) => Promise<void>;
  sleep: (ms: number) => Promise<void>;
  notifyOnce: (notice: FailureNotice) => Promise<void>;
  now?: () => Date;
}

export interface ReviewResult {
  openedIds: string[];
  deferredIds: string[];
  stopped: boolean;
  state: ReviewedState;
}

export function parseReviewedState(raw: string): ReviewedState {
  const value: unknown = JSON.parse(raw);
  if (typeof value !== "object" || value === null) {
    throw new Error("state_not_object");
  }
  const record = value as { reviewedMessageIds?: unknown; updatedAt?: unknown };
  if (!Array.isArray(record.reviewedMessageIds)) {
    throw new Error("state_ids_invalid");
  }
  const ids: string[] = [];
  for (const id of record.reviewedMessageIds) {
    if (typeof id !== "string" || id.length === 0) {
      throw new Error("state_ids_invalid");
    }
    if (!ids.includes(id)) ids.push(id);
  }
  const updatedAt =
    typeof record.updatedAt === "string" && record.updatedAt.length > 0
      ? record.updatedAt
      : "1970-01-01T00:00:00.000Z";
  return { reviewedMessageIds: ids, updatedAt };
}

export function serializeReviewedState(state: ReviewedState): string {
  return `${JSON.stringify(
    {
      reviewedMessageIds: state.reviewedMessageIds,
      updatedAt: state.updatedAt,
    },
    null,
    2,
  )}\n`;
}

function freshIds(candidateIds: readonly string[], reviewed: readonly string[]): string[] {
  const seen = new Set(reviewed);
  const fresh: string[] = [];
  for (const id of candidateIds) {
    if (id.length === 0 || seen.has(id) || fresh.includes(id)) continue;
    fresh.push(id);
  }
  return fresh;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Open new message ids in small batches.
 * A failed batch is retried once. A second failure stops the run and
 * notifies once. Ids from a failed batch stay out of the reviewed list.
 */
export async function reviewNewMessages(options: ReviewOptions): Promise<ReviewResult> {
  const now = options.now ?? (() => new Date());
  const fresh = freshIds(options.candidateIds, options.state.reviewedMessageIds);
  const selected = fresh.slice(0, RUN_CAP);
  const beyondCap = fresh.slice(RUN_CAP);
  const reviewed = new Set(options.state.reviewedMessageIds);
  const opened: string[] = [];
  let notified = false;

  const notify = async (error: unknown): Promise<void> => {
    if (notified) return;
    notified = true;
    try {
      await options.notifyOnce({ step: "openBatch", error: errorText(error) });
    } catch {
      // One notification attempt. A failure to deliver it is not another retry loop.
    }
  };

  const stamp = (): ReviewedState => ({
    reviewedMessageIds: [...reviewed],
    updatedAt: now().toISOString(),
  });

  for (let index = 0; index < selected.length; index += BATCH_SIZE) {
    const batch = selected.slice(index, index + BATCH_SIZE);
    let openedThis = false;
    let failure: unknown;
    for (let attempt = 1; attempt <= 2 && !openedThis; attempt += 1) {
      try {
        await options.openBatch(batch);
        openedThis = true;
      } catch (error) {
        failure = error;
      }
    }
    if (!openedThis) {
      await notify(failure);
      return {
        openedIds: opened,
        deferredIds: [...selected.slice(index), ...beyondCap],
        stopped: true,
        state: stamp(),
      };
    }
    for (const id of batch) reviewed.add(id);
    opened.push(...batch);
    const hasAnother = index + BATCH_SIZE < selected.length;
    if (hasAnother) await options.sleep(BATCH_GAP_MS);
  }

  return {
    openedIds: opened,
    deferredIds: beyondCap,
    stopped: false,
    state: stamp(),
  };
}
