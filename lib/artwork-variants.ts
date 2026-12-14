export type ArtworkQuality = 90 | 100;

type Consumer = {
  resolve: (uri: string) => void;
  reject: (error: Error) => void;
};

type ConversionJob = {
  key: string;
  convert: () => Promise<string>;
  consumers: Set<Consumer>;
};

export type ArtworkVariantRequest = {
  result: Promise<string>;
  cancel: () => void;
};

/**
 * Bounded, per-track/per-quality cache. Conversions are serialized because the
 * platform image manipulator cannot abort work once native conversion starts.
 * Cancellation removes obsolete queued jobs and prevents abandoned results
 * from entering the cache; an already-running native conversion is allowed to
 * finish before the next job begins.
 */
export class ArtworkVariantCache {
  private readonly values = new Map<string, string>();
  private readonly pending = new Map<string, ConversionJob>();
  private readonly queue: ConversionJob[] = [];
  private draining = false;

  constructor(
    private readonly maxEntries = 24,
    private readonly maxQueuedJobs = 2,
    private readonly onEvict?: (uri: string) => void,
  ) {}

  get size() {
    return this.values.size;
  }

  makeKey(trackId: string, sourceUri: string, quality: ArtworkQuality) {
    return JSON.stringify([trackId, sourceUri, quality]);
  }

  request(trackId: string, sourceUri: string, quality: ArtworkQuality, convert: () => Promise<string>): ArtworkVariantRequest {
    const key = this.makeKey(trackId, sourceUri, quality);
    const cached = this.values.get(key);
    if (cached) {
      this.values.delete(key);
      this.values.set(key, cached);
      return { result: Promise.resolve(cached), cancel: () => undefined };
    }

    let job = this.pending.get(key);
    if (!job) {
      if (this.queue.length >= this.maxQueuedJobs) {
        const dropped = this.queue.shift();
        if (dropped) {
          this.pending.delete(dropped.key);
          for (const consumer of dropped.consumers) consumer.reject(new Error("Artwork conversion queue full"));
          dropped.consumers.clear();
        }
      }
      job = { key, convert, consumers: new Set() };
      this.pending.set(key, job);
      this.queue.push(job);
    }

    let consumer: Consumer;
    const result = new Promise<string>((resolve, reject) => {
      consumer = { resolve, reject };
      job!.consumers.add(consumer);
    });
    void this.drain();
    let cancelled = false;
    return {
      result,
      cancel: () => {
        if (cancelled) return;
        cancelled = true;
        job!.consumers.delete(consumer!);
        consumer!.reject(new Error("Artwork conversion request cancelled"));
        if (job!.consumers.size === 0 && this.pending.get(job!.key) === job && this.queue.includes(job!)) {
          this.queue.splice(this.queue.indexOf(job!), 1);
          this.pending.delete(job!.key);
        }
      },
    };
  }

  private async drain() {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.queue.length > 0) {
        const job = this.queue.shift()!;
        if (this.pending.get(job.key) !== job || job.consumers.size === 0) continue;
        try {
          const uri = await job.convert();
          if (!uri) throw new Error("Artwork converter returned an empty URI");
          if (job.consumers.size > 0 && this.pending.get(job.key) === job) {
            this.remember(job.key, uri);
            for (const consumer of job.consumers) consumer.resolve(uri);
          }
        } catch (error) {
          const normalized = error instanceof Error ? error : new Error(String(error));
          for (const consumer of job.consumers) consumer.reject(normalized);
        } finally {
          job.consumers.clear();
          if (this.pending.get(job.key) === job) this.pending.delete(job.key);
        }
      }
    } finally {
      this.draining = false;
      if (this.queue.length > 0) void this.drain();
    }
  }

  private remember(key: string, uri: string) {
    const previous = this.values.get(key);
    if (previous && previous !== uri) this.onEvict?.(previous);
    this.values.delete(key);
    this.values.set(key, uri);
    while (this.values.size > this.maxEntries) {
      const oldestKey = this.values.keys().next().value as string | undefined;
      if (oldestKey === undefined) break;
      const oldestUri = this.values.get(oldestKey);
      this.values.delete(oldestKey);
      if (oldestUri) this.onEvict?.(oldestUri);
    }
  }
}
