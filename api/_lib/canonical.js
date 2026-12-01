/* WO24 canonical reusable-content extraction + hashing + PII heuristics.
   SERVER-SIDE authority: the client sends raw profile content; ONLY the allowlisted
   template properties below are ever stored/published. Customer answers, company,
   settings, calendar, pins, curation, views, shift and internal objection ids are
   NEVER extracted. Placeholders ([NAME], [ADDRESS], {{CUE}}) are preserved verbatim. */
import { createHash } from 'node:crypto';

export const LIMITS = { maxBytes: 200 * 1024, maxStages: 30, maxObjs: 300, maxStr: 4000, maxArr: 100 };

const str = (v, max = LIMITS.maxStr) => typeof v === 'string' ? v.slice(0, max) : '';
const arr = (v, max = LIMITS.maxArr) => Array.isArray(v) ? v.slice(0, max) : [];

export function extractReusable(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const script = arr(raw.script, LIMITS.maxStages).map(s => ({
    tag: str(s.tag, 80), short: str(s.short, 80), title: str(s.title, 200),
    next: str(s.next, 200), coach: str(s.coach, 1000),
    blocks: arr(s.blocks, 50).map(b => ({
      title: str(b.title, 200),
      lines: arr(b.lines, 100).map(l => typeof l === 'string' ? { t: str(l), cue: '' } : { t: str(l && l.t), cue: str(l && l.cue, 120) }),
      phrases: arr(b.phrases, 50).map(p => str(p, 500)),
      note: str(b.note, 500),
      branches: arr(b.branches, 20).map(br => ({ k: str(br.k, 20), label: str(br.label, 120), say: arr(br.say, 30).map(x => str(x)) }))
    }))
  }));
  const obj = arr(raw.obj, LIMITS.maxObjs).map(o => ({
    cat: str(o.cat, 60), em: str(o.em, 16), title: str(o.title, 200),
    cues: arr(o.cues, 30).map(c => str(c, 200)), kw: arr(o.kw, 30).map(k => str(k, 60)),
    say: arr(o.say, 30).map(s => str(s)), next: str(o.next, 200),
    branches: arr(o.branches, 20).map(br => ({ k: str(br.k, 20), label: str(br.label, 120), say: arr(br.say, 30).map(x => str(x)) }))
  }));
  const cats = {};
  if (raw.cats && typeof raw.cats === 'object')
    for (const k of Object.keys(raw.cats).slice(0, 40)) {
      const c = raw.cats[k] || {};
      cats[str(k, 60)] = { em: str(c.em, 16), name: str(c.name, 80), sub: str(c.sub, 80) };
    }
  return { schema: 'callassist-reusable-v1', script, obj, cats };
}

/* stable canonical JSON: object keys sorted, array order preserved (order is meaningful) */
export function canonicalJSON(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonicalJSON).join(',') + ']';
  return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonicalJSON(v[k])).join(',') + '}';
}

export function contentHash(content) {
  return createHash('sha256').update(canonicalJSON(content)).digest('hex');
}

/* PII heuristics — a REVIEW FLAG, not a guarantee. Regex alone cannot prove safety.
   Flags: emails, long digit runs (phones), street-address shapes. Placeholders pass. */
export function piiFlags(content) {
  const text = JSON.stringify(content);
  const flags = [];
  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text.replace(/example\.(com|org|net)/gi, ''))) flags.push('email-like');
  if (/(?:\+?\d[\d ().-]{6,}\d)/.test(text)) flags.push('phone-like');
  if (/\b\d{1,5}\s+[A-Z][a-z]+\s+(St|Street|Ave|Avenue|Rd|Road|Blvd|Drive|Dr|Lane|Ln|Way|Court|Ct)\b/.test(text)) flags.push('address-like');
  return flags;
}

export function titleSlug(title) {
  return String(title || 'script').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'script';
}