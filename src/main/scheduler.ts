import { createScheduler } from '../core/runs/scheduler'

// The shell's own timers (a pause that ends, work beside me, drag files): the brain has its own.
export const scheduler = createScheduler({ now: () => Date.now() })
