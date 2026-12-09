import { z } from 'zod';
import {
  ApplicationError,
  assertDataScope,
  type AutomaticWorkService,
  type AutomaticWorkSnapshot,
  type RequestContext,
} from '@hh/contracts';
import type { StorageService } from '@hh/storage';

const stateSchema = z.strictObject({
  paused: z.boolean(),
  changedAt: z.number().finite().nullable(),
});
type State = z.infer<typeof stateSchema>;
const collection = 'automatic-work';
const id = 'account';
const initial: State = { paused: false, changedAt: null };

/**
 * Persists the account-wide automatic work switch. Every admission check reads it, so a pause set
 * in one client stops schedules, events and background jobs everywhere until it is turned off.
 */
export function createAutomaticWorkService(options: {
  storage: StorageService;
  now?: () => number;
}): AutomaticWorkService {
  const now = options.now ?? Date.now;
  function view(state: State): AutomaticWorkSnapshot {
    return {
      paused: state.paused,
      changedAt: state.changedAt === null ? null : new Date(state.changedAt).toISOString(),
    };
  }
  async function read(context: RequestContext): Promise<State> {
    assertDataScope(context.scope);
    const row = await options.storage.accountTransaction(context, (tx) =>
      tx.get<State>(collection, id),
    );
    return row ? stateSchema.parse(row.value) : initial;
  }
  return {
    async paused(context) {
      return (await read(context)).paused;
    },
    async snapshot(context) {
      return view(await read(context));
    },
    async update(context, input) {
      if (typeof input?.paused !== 'boolean')
        throw new ApplicationError('invalid_request', 'A paused flag is required');
      const state = await options.storage.accountTransaction(context, async (tx) => {
        const row = await tx.get<State>(collection, id);
        const current = row ? stateSchema.parse(row.value) : initial;
        if (current.paused === input.paused) return current;
        const value: State = { paused: input.paused, changedAt: now() };
        await tx.put(collection, { id, expectedRevision: row?.revision ?? null, value });
        return value;
      });
      return view(state);
    },
  };
}
