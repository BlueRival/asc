// Two Node.js processes, each with its own ASC from the built package, and one layer and one
// source that both of them use, as with a store that the instances of an application share.
// Each process makes three gets of one key at the same time.
//
// ASC joins the gets of one key inside a process, not between processes. So each process
// asks the shared layer once, and the source is asked twice at most: once by each process.
// It is asked once when one process has put the value in the shared layer before the other
// one looks there.
//
// The layer and the source are kept in this process. worker.cjs is one of the two
// processes: it reaches them through the messages that Node.js passes between a process and
// the one that started it. Nothing here waits for time to pass: the order of the gets is
// set by which message is answered when.

import { fork, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const worker = fileURLToPath(new URL('worker.cjs', import.meta.url));

const SET = 'set ';
const VALUE = 'value ';

/** How the two processes run, and how often the source may be asked then. */
interface Scenario {
  readonly name: string;
  /** No get of the shared layer is answered before this many have arrived. */
  readonly waitFor: number;
  /** True: both start together. False: the second starts when the first has ended. */
  readonly together: boolean;
  readonly sourceCalls: readonly number[];
}

const SCENARIOS: readonly Scenario[] = [
  // Neither process finds the key in the shared layer, so each asks the source.
  { name: 'gets that overlap', waitFor: 2, together: true, sourceCalls: [2] },
  // The second process finds what the first one put in the shared layer.
  {
    name: 'one after the other',
    waitFor: 1,
    together: false,
    sourceCalls: [1],
  },
  // Nothing is held. Whatever the order turns out to be, it is one of the two above.
  { name: 'both at once', waitFor: 1, together: true, sourceCalls: [1, 2] },
];

/** Gives a process the answer of the shared layer to its get. */
type Answer = (text: string) => void;

/** The layer and the source that the two processes share. */
interface Shared {
  /** A get of the layer. Answered when enough gets have arrived, which may be at once. */
  readonly get: (answer: Answer) => void;
  readonly set: (value: string) => void;
  readonly source: () => void;
  /** How often the layer and the source were asked. */
  readonly asked: () => Asked;
}

interface Asked {
  readonly layerGets: number;
  readonly sourceCalls: number;
}

function share(waitFor: number): Shared {
  const waiting: Answer[] = [];
  let value: string | undefined;
  let layerGets = 0;
  let sourceCalls = 0;
  return {
    get: answer => {
      layerGets += 1;
      waiting.push(answer);
      if (layerGets < waitFor) {
        return;
      }
      const text = value === undefined ? 'miss' : `hit ${value}`;
      for (const each of waiting.splice(0)) {
        each(text);
      }
    },
    set: stored => {
      value = stored;
    },
    source: () => {
      sourceCalls += 1;
    },
    asked: () => ({ layerGets, sourceCalls }),
  };
}

interface Run {
  readonly folder: string;
  readonly limitMs: number;
  readonly shared: Shared;
}

/** How a process ended: the value its three gets resolved to, and what went wrong, if anything. */
interface Ended {
  readonly value: string;
  readonly fault: string;
}

// Does what a process asked of the layer or the source. False: it asked neither.
function serve(shared: Shared, answer: Answer, said: string): boolean {
  if (said === 'get') {
    shared.get(answer);
    return true;
  }
  if (said === 'source') {
    shared.source();
    return true;
  }
  if (said.startsWith(SET)) {
    shared.set(said.slice(SET.length));
    return true;
  }
  return false;
}

interface Started {
  readonly child: ChildProcess;
  readonly answer: Answer;
  /** What the process wrote to stderr, piece by piece. */
  readonly written: readonly string[];
}

function start(run: Run, name: string): Started {
  const child = fork(worker, [run.folder, name], {
    timeout: run.limitMs,
    killSignal: 'SIGKILL',
    // Its stderr comes here, to be checked. The last item is the channel for the messages.
    stdio: ['ignore', 'inherit', 'pipe', 'ipc'],
  });
  const written: string[] = [];
  child.stderr?.on('data', (chunk: Readonly<Buffer>) => {
    written.push(chunk.toString());
  });
  return {
    child,
    written,
    answer: text => {
      child.send(text);
    },
  };
}

// Runs one process to its end. The process closes its channel for the messages once it has
// sent its value. It must then exit by itself, though that value is still in the memory of
// its ASC.
async function runProcess(run: Run, name: string): Promise<Ended> {
  const { child, answer, written } = start(run, name);
  let value = '';
  let fault = '';
  child.on('message', message => {
    const said = typeof message === 'string' ? message : '';
    if (said.startsWith(VALUE)) {
      value = said.slice(VALUE.length);
    } else if (!serve(run.shared, answer, said)) {
      fault = `process ${name} sent ${JSON.stringify(message)}`;
    }
  });
  // 'close' comes after the process has ended and all it wrote to stderr has arrived.
  const code = await new Promise<number | null>(done => {
    child.once('close', done);
  });
  if (code !== 0) {
    fault = `process ${name} failed, or did not exit within ${String(run.limitMs)} ms`;
  }
  if (written.length > 0) {
    fault = `process ${name} wrote to stderr: ${written.join('')}`;
  }
  return { value, fault };
}

function judge(
  scenario: Scenario,
  asked: Asked,
  ended: readonly Ended[],
): string {
  const { layerGets, sourceCalls } = asked;
  const values = new Set(ended.map(each => each.value)).size;
  const allowed = scenario.sourceCalls.join(' or ');
  const faults = [
    ...ended.map(each => each.fault),
    layerGets === 2
      ? ''
      : `the shared layer was asked ${String(layerGets)} times, not once by each process`,
    scenario.sourceCalls.includes(sourceCalls)
      ? ''
      : `the source was asked ${String(sourceCalls)} times, not ${allowed}`,
    values === sourceCalls
      ? ''
      : `the processes got ${String(values)} different values from ${String(sourceCalls)} answers of the source`,
  ].filter(fault => fault !== '');
  return faults.length === 0
    ? ''
    : `two processes, ${scenario.name}: ${faults.join('; ')}`;
}

async function runScenario(
  folder: string,
  limitMs: number,
  scenario: Scenario,
): Promise<string> {
  const shared = share(scenario.waitFor);
  const run = { folder, limitMs, shared };
  const ended = scenario.together
    ? await Promise.all([runProcess(run, 'one'), runProcess(run, 'two')])
    : [await runProcess(run, 'one'), await runProcess(run, 'two')];
  return judge(scenario, shared.asked(), ended);
}

/**
 * Runs two processes on a shared layer, in each way they can meet there. Resolves to one
 * text for each way that went wrong, and to an empty text for each that went right. Each
 * process is killed when it runs longer than limitMs.
 */
export async function twoProcesses(
  folder: string,
  limitMs: number,
): Promise<readonly string[]> {
  return await Promise.all(
    SCENARIOS.map(
      async scenario => await runScenario(folder, limitMs, scenario),
    ),
  );
}
