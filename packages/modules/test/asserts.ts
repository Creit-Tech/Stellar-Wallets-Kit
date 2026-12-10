import { expect } from "vitest";

/**
 * Returns the rejection reason of the promise returned by `fn`, failing the
 * test if it resolves. Port of Deno's `assertRejects` for the simple
 * single-argument form used across the module test suite.
 */
export async function assertRejects(fn: () => unknown | Promise<unknown>): Promise<unknown> {
  try {
    await fn();
  } catch (error) {
    return error;
  }
  expect.unreachable("Expected the promise to reject, but it resolved.");
}
