// The timers the memory layer uses to drop an entry once its time is up. A test passes its
// own, so no test waits for time to pass.

/** Stops a timer that has not fired yet. */
export type Cancel = () => void;

/** Starts timers. */
export interface Timers {
  /** Calls the callback once, after the given number of milliseconds. */
  readonly start: (callback: () => void, ms: number) => Cancel;
}

/**
 * The timers of Node.js. A timer does not keep the process running: a cached value must
 * not keep a program from ending.
 */
export const nodeTimers: Timers = {
  start: (callback, ms) => {
    const timer = setTimeout(callback, ms);
    timer.unref();
    return () => {
      clearTimeout(timer);
    };
  },
};
