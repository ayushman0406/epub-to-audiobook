import type { RenderReply, RenderRequest } from '../../src/lib/render/protocol';

type Post = (reply: RenderReply, transfer?: Transferable[]) => void;

/**
 * A Worker that runs in this thread. `start` gets the function that answers the page, and gives back the one that takes
 * the page's requests. Messages are cloned, and what is transferred is gone on the side it came from, as between threads.
 */
export class FakeWorker extends EventTarget {
  terminated = false;
  readonly #onRequest: (request: RenderRequest) => void;

  constructor(start: (post: Post) => (request: RenderRequest) => void) {
    super();
    this.#onRequest = start((reply, transfer = []) => {
      const data = structuredClone(reply, { transfer });
      queueMicrotask(() => {
        if (!this.terminated) this.dispatchEvent(new MessageEvent('message', { data }));
      });
    });
  }

  postMessage(request: RenderRequest, transfer: Transferable[] = []) {
    const copy = structuredClone(request, { transfer });
    queueMicrotask(() => {
      if (!this.terminated) this.#onRequest(copy);
    });
  }

  terminate() {
    this.terminated = true;
  }
}
