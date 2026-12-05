import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BATCH_GAP_MS,
  BATCH_SIZE,
  RUN_CAP,
  parseReviewedState,
  reviewNewMessages,
  serializeReviewedState,
  type FailureNotice,
  type ReviewedState,
} from "../src/pacing.ts";

const fixedNow = () => new Date("2026-12-07T15:00:00.000Z");

function emptyState(): ReviewedState {
  return {
    reviewedMessageIds: [],
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

function ids(count: number, prefix = "msg_example_"): string[] {
  return Array.from({ length: count }, (_, index) => `${prefix}${index + 1}`);
}

test("constants match the routine prompt", () => {
  assert.equal(BATCH_SIZE, 10);
  assert.equal(BATCH_GAP_MS, 20_000);
  assert.equal(RUN_CAP, 60);
});

test("opens in batches of 10 and waits between batches", async () => {
  const batches: number[] = [];
  const gaps: number[] = [];
  const result = await reviewNewMessages({
    candidateIds: ids(25),
    state: emptyState(),
    now: fixedNow,
    openBatch: async (batch) => {
      batches.push(batch.length);
    },
    sleep: async (ms) => {
      gaps.push(ms);
    },
    notifyOnce: async () => {
      throw new Error("should not notify");
    },
  });
  assert.deepEqual(batches, [10, 10, 5]);
  assert.deepEqual(gaps, [BATCH_GAP_MS, BATCH_GAP_MS]);
  assert.equal(result.stopped, false);
  assert.equal(result.openedIds.length, 25);
  assert.deepEqual(result.deferredIds, []);
  assert.equal(result.state.reviewedMessageIds.length, 25);
  assert.equal(result.state.updatedAt, "2026-12-07T15:00:00.000Z");
});

test("skips ids already reviewed and duplicate candidates", async () => {
  const opened: string[] = [];
  const result = await reviewNewMessages({
    candidateIds: ["msg_example_1", "msg_example_2", "msg_example_2", "msg_example_3", ""],
    state: {
      reviewedMessageIds: ["msg_example_1"],
      updatedAt: "2026-12-01T00:00:00.000Z",
    },
    now: fixedNow,
    openBatch: async (batch) => {
      opened.push(...batch);
    },
    sleep: async () => {},
    notifyOnce: async () => {
      throw new Error("should not notify");
    },
  });
  assert.deepEqual(opened, ["msg_example_2", "msg_example_3"]);
  assert.equal(result.stopped, false);
  assert.ok(result.state.reviewedMessageIds.includes("msg_example_1"));
});

test("caps a run at 60 and defers the rest", async () => {
  let sleeps = 0;
  const result = await reviewNewMessages({
    candidateIds: ids(61),
    state: emptyState(),
    now: fixedNow,
    openBatch: async () => {},
    sleep: async () => {
      sleeps += 1;
    },
    notifyOnce: async () => {
      throw new Error("should not notify");
    },
  });
  assert.equal(result.openedIds.length, 60);
  assert.deepEqual(result.deferredIds, ["msg_example_61"]);
  assert.equal(sleeps, 5);
});

test("retries a failed batch once and continues when the retry works", async () => {
  let calls = 0;
  const result = await reviewNewMessages({
    candidateIds: ids(12),
    state: emptyState(),
    now: fixedNow,
    openBatch: async () => {
      calls += 1;
      if (calls === 1) throw new Error("quota");
    },
    sleep: async () => {},
    notifyOnce: async () => {
      throw new Error("should not notify");
    },
  });
  assert.equal(calls, 3);
  assert.equal(result.stopped, false);
  assert.equal(result.openedIds.length, 12);
});

test("stops after the retry fails, notifies once, and does not mark the batch reviewed", async () => {
  const notices: FailureNotice[] = [];
  const openedBatches: number[] = [];
  const result = await reviewNewMessages({
    candidateIds: ids(15),
    state: emptyState(),
    now: fixedNow,
    openBatch: async (batch) => {
      openedBatches.push(batch.length);
      throw new Error("quota");
    },
    sleep: async () => {
      throw new Error("should not sleep after a stop");
    },
    notifyOnce: async (notice) => {
      notices.push(notice);
    },
  });
  assert.equal(openedBatches.length, 2);
  assert.equal(result.stopped, true);
  assert.deepEqual(result.openedIds, []);
  assert.equal(result.deferredIds.length, 15);
  assert.deepEqual(notices, [{ step: "openBatch", error: "quota" }]);
  assert.deepEqual(result.state.reviewedMessageIds, []);
});

test("a failed notification is not retried", async () => {
  let notifications = 0;
  const result = await reviewNewMessages({
    candidateIds: ids(1),
    state: emptyState(),
    now: fixedNow,
    openBatch: async () => {
      throw new Error("quota");
    },
    sleep: async () => {},
    notifyOnce: async () => {
      notifications += 1;
      throw new Error("chat unavailable");
    },
  });
  assert.equal(notifications, 1);
  assert.equal(result.stopped, true);
});

test("reviewed-id state file round-trips and rejects a bad id", () => {
  const raw = serializeReviewedState({
    reviewedMessageIds: ["msg_example_1001", "msg_example_1001", "msg_example_1002"],
    updatedAt: "2026-12-05T15:00:00.000Z",
  });
  const parsed = parseReviewedState(raw);
  assert.deepEqual(parsed.reviewedMessageIds, ["msg_example_1001", "msg_example_1002"]);
  assert.throws(() => parseReviewedState('{"reviewedMessageIds":[1]}'), /state_ids_invalid/);
});
