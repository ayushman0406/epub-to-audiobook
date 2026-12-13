/**
 * Lets the page draw and answer clicks between two pieces of work. A timer would do too, but browsers slow timers
 * down to one a second, or one a minute, in a tab nobody is looking at.
 */
export function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(undefined);
  });
}
