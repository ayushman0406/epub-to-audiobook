import { readFileSync } from 'node:fs';
import type { BrowserContext } from '@playwright/test';

interface Rule { path: RegExp; headers: [name: string, value: string][] }

/** A path pattern from _headers as a regular expression: `*` matches anything, `:name` one part of the path. */
const pattern = (path: string) =>
  new RegExp(`^${path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/:\w+/g, '[^/]+')}$`);

/** Reads a _headers file: a path pattern at the start of a line, then its headers indented under it. */
export function readRules(text: string): Rule[] {
  const rules: Rule[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      rules.push({ path: pattern(line.trim()), headers: [] });
      continue;
    }
    const [, name = '', value = ''] = /^\s*([^:]+):\s*(.*)$/.exec(line) ?? [];
    rules.at(-1)?.headers.push([name.trim().toLowerCase(), value.trim()]);
  }
  return rules;
}

/** The headers Cloudflare Pages adds to a path. Like Cloudflare, it joins a header that two rules set with ", ". */
export function headersFor(rules: Rule[], path: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const rule of rules.filter(({ path: matches }) => matches.test(path))) {
    for (const [name, value] of rule.headers) headers[name] = headers[name] === undefined ? value : `${headers[name]}, ${value}`;
  }
  return headers;
}

/** Gives every response from `origin` the headers that dist/_headers gives its path, as the site gets them on Cloudflare. */
export async function serveLikeCloudflare(context: BrowserContext, origin: string): Promise<void> {
  const rules = readRules(readFileSync('dist/_headers', 'utf8'));
  await context.route((url) => url.origin === origin, async (route) => {
    const response = await route.fetch();
    const { pathname } = new URL(route.request().url());
    await route.fulfill({ response, headers: { ...response.headers(), ...headersFor(rules, pathname) } });
  });
}
