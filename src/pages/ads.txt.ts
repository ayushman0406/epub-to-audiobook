import type { APIRoute } from 'astro';
import { ADSENSE } from '../config';
import { adsTxt } from '../lib/site/ads';

export const GET: APIRoute = () => new Response(adsTxt(ADSENSE), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
