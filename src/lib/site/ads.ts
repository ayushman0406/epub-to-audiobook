export interface AdsenseConfig { client: string; slots: Record<AdSlotName, string> }
export type AdSlotName = 'belowTool' | 'pageEnd' | 'inArticle';

const CLIENT = /^ca-pub-\d+$/;
const SLOT = /^\d+$/;

/** The publisher id, or undefined while AdSense isn't set up. A malformed one stops the build rather than the ads. */
export function adsenseClient({ client }: AdsenseConfig): string | undefined {
  if (!client) return undefined;
  if (!CLIENT.test(client)) throw new Error(`ADSENSE.client in src/config.ts should look like ca-pub-1234567890123456, not "${client}".`);
  return client;
}

/** What an ad unit needs, or undefined when the publisher or the unit's id is missing. */
export function adUnit(ads: AdsenseConfig, slot: AdSlotName): { client: string; slotId: string } | undefined {
  const client = adsenseClient(ads);
  const slotId = ads.slots[slot];
  if (!client || !slotId) return undefined;
  if (!SLOT.test(slotId)) throw new Error(`ADSENSE.slots.${slot} in src/config.ts should be the ad unit's number, not "${slotId}".`);
  return { client, slotId };
}

/** The ads.txt line that tells buyers who may sell this site's ad space. */
export function adsTxt(ads: AdsenseConfig): string {
  const client = adsenseClient(ads);
  if (!client) return '# AdSense is not set up yet. Put the publisher id in src/config.ts.\n';
  return `google.com, ${client.slice('ca-'.length)}, DIRECT, f08c47fec0942fa0\n`;
}
