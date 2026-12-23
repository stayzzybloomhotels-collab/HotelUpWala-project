import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pageSeo, seoHtmlTags } from '../src/seo/hotelSeo.js';

const API_BASE_URL = (
  process.env.SEO_API_BASE_URL
  || process.env.VITE_API_BASE_URL
  || 'https://hotelupwala-project-production.up.railway.app/api/v1'
).replace(/\/+$/, '');
const VENDOR_HOSTNAME = new URL(
  process.env.VITE_VENDOR_PORTAL_URL || 'https://www.upwalaextranet.com',
).hostname.replace(/^www\./, '');

export function isVendorPortalRequest(request) {
  const hostname = String(request.headers?.host || request.headers?.['x-forwarded-host'] || '')
    .split(':')[0]
    .toLowerCase()
    .replace(/^www\./, '');
  return hostname === VENDOR_HOSTNAME;
}

export async function fetchPublicApi(path) {
  return fetch(`${API_BASE_URL}${path}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
}

export async function readClientHtml() {
  return readFile(resolve(process.cwd(), 'dist', 'index.html'), 'utf8');
}

export async function renderSeoHtml(response, seo, statusCode = 200, initialContent = '') {
  let html = await readClientHtml();
  html = html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\b[^>]*(?:name|property)=["'](?:description|robots|og:[^"']+|twitter:[^"']+)["'][^>]*>/gi, '')
    .replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi, '')
    .replace('<div id="root"></div>', `<div id="root">${initialContent}</div>`)
    .replace('</head>', `${seoHtmlTags(seo)}\n</head>`);
  response.statusCode = statusCode;
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  if (statusCode === 404) response.setHeader('X-Robots-Tag', 'noindex, follow');
  response.end(html);
}

export function escapeSeoHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getCitySeo(cityKey, cityName) {
  const search = `?city=${encodeURIComponent(cityKey)}`;
  const name = cityName || cityKey.replace(/[-_]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  return pageSeo('/hotels', search, name);
}
