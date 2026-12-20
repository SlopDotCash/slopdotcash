// spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery"

export interface Puller {
  readonly next: () => Promise<Uint8Array | undefined>;
  readonly cancel: () => Promise<void>;
}

/** @throws {never} */
export function pulled(source: Puller): ReadableStream<Uint8Array> {
  let cancelled = false;
  return new ReadableStream<Uint8Array>(
    {
      pull: async (controller) => {
        let part: Uint8Array | undefined;
        try {
          part = await source.next();
        } catch (error) {
          if (!cancelled) throw error;
          return;
        }
        if (cancelled) return;
        if (part === undefined) controller.close();
        else controller.enqueue(part);
      },
      cancel: async () => {
        cancelled = true;
        await source.cancel();
      },
    },
    { highWaterMark: 0 },
  );
}
