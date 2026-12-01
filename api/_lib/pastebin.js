/* WO24 Pastebin adapter — OFFICIAL API only (https://pastebin.com/doc_api, verified
   2026-12-01). No HTML scraping. Credentials live ONLY in server env:
     PASTEBIN_API_DEV_KEY   (required; from a Pastebin member account)
     PASTEBIN_API_USER_KEY  (required for PRIVATE pastes; from api_login.php, cache it —
                             it does not expire until regenerated; only one active key)
     PASTEBIN_VISIBILITY    'private' (default) | 'unlisted' (explicit opt-in; unlisted =
                             anyone with the link; NEVER public)
     PASTEBIN_EXPIRE        N|10M|1H|1D|1W|2W|1M|6M|1Y (default N)
   Verified limits (official docs): free accounts cap 25 unlisted / 10 private pastes;
   private pastes require api_user_key; retrieval of private pastes uses api_raw.php
   (api_option=show_paste). Exact request-rate limits are not published on the doc page
   (marked unverified). Expiration/capacity/deletion behaviors are implemented below.
   A mock adapter with the same interface is provided for tests/local-unconfigured use. */

const POST_URL = 'https://pastebin.com/api/api_post.php';
const RAW_URL = 'https://pastebin.com/api/api_raw.php';

export function createPastebinAdapter(env = process.env, fetchImpl = globalThis.fetch) {
  const devKey = env.PASTEBIN_API_DEV_KEY || '';
  const userKey = env.PASTEBIN_API_USER_KEY || '';
  const visibility = env.PASTEBIN_VISIBILITY === 'unlisted' ? 'unlisted' : 'private';
  const expire = ['N', '10M', '1H', '1D', '1W', '2W', '1M', '6M', '1Y'].includes(env.PASTEBIN_EXPIRE) ? env.PASTEBIN_EXPIRE : 'N';
  const configured = () => !!devKey && (visibility === 'unlisted' || !!userKey);

  async function post(url, params, timeoutMs = 12000) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    let r;
    try {
      r = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString(), signal: ctl.signal });
    } catch (e) {
      // Network failure/timeout AFTER the request may have been processed => ambiguous.
      const err = new Error('pastebin-network'); err.ambiguous = true; throw err;
    } finally { clearTimeout(t); }
    const text = (await r.text()).trim();
    if (/^Bad API request/i.test(text)) { const err = new Error(text.slice(0, 160)); err.ambiguous = false; throw err; }
    return text;
  }

  return {
    kind: 'pastebin-official', visibility, expire, configured,
    /* createPaste resolves {pasteKey, pasteUrl}. Title carries the version id so an
       ambiguous upload can be reconciled via the official list API (no duplicates). */
    async createPaste({ title, code }) {
      if (!configured()) { const e = new Error('pastebin-unconfigured'); e.ambiguous = false; throw e; }
      const params = { api_dev_key: devKey, api_option: 'paste', api_paste_code: code, api_paste_name: title.slice(0, 100), api_paste_format: 'json', api_paste_expire_date: expire, api_paste_private: visibility === 'private' ? '2' : '1' };
      if (userKey) params.api_user_key = userKey;
      const url = await post(POST_URL, params);
      const m = /^https:\/\/pastebin\.com\/([A-Za-z0-9]{4,16})$/.exec(url);
      if (!m) { const e = new Error('pastebin-unexpected-response'); e.ambiguous = true; throw e; }
      return { pasteKey: m[1], pasteUrl: url };
    },
    async findPasteByTitle(title) {
      if (!configured() || !userKey) return null;
      const xml = await post(POST_URL, { api_dev_key: devKey, api_user_key: userKey, api_option: 'list', api_results_limit: '50' });
      if (/No pastes found/i.test(xml)) return null;
      const blocks = xml.split('<paste>').slice(1);
      for (const b of blocks) {
        const t = (/<paste_title>([\s\S]*?)<\/paste_title>/.exec(b) || [])[1] || '';
        const k = (/<paste_key>([\s\S]*?)<\/paste_key>/.exec(b) || [])[1] || '';
        if (t === title && k) return { pasteKey: k, pasteUrl: 'https://pastebin.com/' + k };
      }
      return null;
    },
    async getPaste(pasteKey) {
      if (!configured()) { const e = new Error('pastebin-unconfigured'); e.ambiguous = false; throw e; }
      const params = { api_dev_key: devKey, api_option: 'show_paste', api_paste_key: pasteKey };
      if (userKey) params.api_user_key = userKey;
      return post(RAW_URL, params); // official raw retrieval incl. private pastes
    },
    async deletePaste(pasteKey) {
      if (!configured() || !userKey) { const e = new Error('pastebin-unconfigured'); e.ambiguous = false; throw e; }
      return post(POST_URL, { api_dev_key: devKey, api_user_key: userKey, api_option: 'delete', api_paste_key: pasteKey });
    }
  };
}

/* Mock adapter: same interface, in-memory, injectable behavior for tests/local mode.
   NEVER silently substituted for the real service in production paths — the API
   reports adapter:'mock' and publication status 'unconfigured' when keys are absent. */
export function createMockPastebinAdapter(opts = {}) {
  const store = new Map();
  let n = 0;
  const api = {
    kind: 'mock', visibility: opts.visibility || 'private', expire: 'N',
    failNext: !!opts.failNext, ambiguous: !!opts.ambiguous, // settable on the adapter for tests
    configured: () => opts.configured !== false,
    async createPaste({ title, code }) {
      if (api.failNext) { const e = new Error('mock failure'); e.ambiguous = api.ambiguous; api.failNext = false; throw e; }
      const pasteKey = 'mock' + (++n).toString().padStart(4, '0');
      store.set(pasteKey, { title, code });
      return { pasteKey, pasteUrl: 'https://pastebin.com/' + pasteKey };
    },
    async findPasteByTitle(title) { for (const [k, v] of store) if (v.title === title) return { pasteKey: k, pasteUrl: 'https://pastebin.com/' + k }; return null; },
    async getPaste(key) { const v = store.get(key); if (!v) throw new Error('Bad API request, invalid permission to view this paste or invalid api_paste_key'); return v.code; },
    async deletePaste(key) { if (!store.delete(key)) throw new Error('Bad API request, invalid permission to remove paste'); return 'Paste Removed'; },
    _store: store
  };
  return api;
}