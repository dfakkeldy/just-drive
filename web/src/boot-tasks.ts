// Boot reads that need only the manifest start together (main.ts), and each one still waits at its own line.
// A wait on a read that has already arrived would not end the task. So `take` first gives the browser a new task:
// the boot keeps its task breaks where the network waits put them, and the first frame and Start stay responsive.

/** A boot read started early. The waiting line handles any failure. Taking the read releases it. */
export class EarlyRead<T> {
  private read: Promise<T> | null;
  constructor(read: Promise<T>) {
    read.catch(() => { /* the waiting line reports it */ });
    this.read = read;
  }

  /** Waits for the read in a new task, as the network wait before it did. */
  take(): Promise<T> {
    const read = this.read;
    if (!read) throw Error('A boot read was taken more often than its uses');
    this.read = null;
    return inTask(read);
  }
}

/** Starts a read early, for one line that waits for it. */
export function early<T>(read: Promise<T>): EarlyRead<T> {
  return new EarlyRead(read);
}

/** A new task. scheduler.yield where it exists; otherwise a message, which a hidden tab does not hold back as it does a timer. */
export function nextTask(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (typeof scheduler?.yield === 'function') return scheduler.yield();
  return new Promise(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => { channel.port1.close(); resolve(); };
    channel.port2.postMessage(null);
  });
}

async function inTask<T>(read: Promise<T>): Promise<T> {
  await nextTask();
  return read;
}
