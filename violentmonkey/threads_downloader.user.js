// ==UserScript==
// @name         Threads Post Downloader
// @namespace    https://github.com/neo-anderson/scripts
// @version      2.1.2
// @description  Download full-quality images, videos, and a sidecar JSON metadata file from Threads posts, with a non-intrusive media-count overlay on each post.
// @match        *://*.threads.net/*
// @match        *://*.threads.com/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      cdninstagram.com
// @connect      *.cdninstagram.com
// @connect      fbcdn.net
// @connect      *.fbcdn.net
// @connect      threads.com
// @connect      *.threads.com
// @connect      threads.net
// @connect      *.threads.net
// @connect      *
// ==/UserScript==

(function () {
  'use strict';

  // ── Settings ────────────────────────────────────────────────────────────────
  const DEFAULTS = {
    // Available placeholders: {username}, {date}, {post_id}, {index}
    filenameTemplate: '{username}_{date}_{post_id}_{index}',
    jsonTemplate: '{username}_{date}_{post_id}',
    downloadJson: true,
    showOnTextOnlyPosts: false,
    debug: false,
  };

  const settings = {
    filenameTemplate: GM_getValue('filenameTemplate', DEFAULTS.filenameTemplate),
    jsonTemplate: GM_getValue('jsonTemplate', DEFAULTS.jsonTemplate),
    downloadJson: GM_getValue('downloadJson', DEFAULTS.downloadJson),
    showOnTextOnlyPosts: GM_getValue('showOnTextOnlyPosts', DEFAULTS.showOnTextOnlyPosts),
    debug: GM_getValue('debug', DEFAULTS.debug),
  };

  function dbg(...args) {
    if (!settings.debug) return;
    const ts = new Date().toISOString().slice(11, 23);
    console.log(`[ThreadsDL ${ts}]`, ...args);
  }

  function registerMenuCommands() {
    GM_registerMenuCommand('Set media filename template', () => {
      const val = prompt(
        'Media filename template (without extension).\nPlaceholders: {username}, {date}, {post_id}, {index}',
        settings.filenameTemplate
      );
      if (val && val.trim()) {
        settings.filenameTemplate = val.trim();
        GM_setValue('filenameTemplate', settings.filenameTemplate);
      }
    });

    GM_registerMenuCommand('Set JSON filename template', () => {
      const val = prompt(
        'Sidecar JSON filename template (without .json).\nPlaceholders: {username}, {date}, {post_id}',
        settings.jsonTemplate
      );
      if (val && val.trim()) {
        settings.jsonTemplate = val.trim();
        GM_setValue('jsonTemplate', settings.jsonTemplate);
      }
    });

    GM_registerMenuCommand(
      `Sidecar JSON: ${settings.downloadJson ? 'ON' : 'OFF'} (click to toggle)`,
      () => {
        settings.downloadJson = !settings.downloadJson;
        GM_setValue('downloadJson', settings.downloadJson);
        location.reload();
      }
    );

    GM_registerMenuCommand(
      `Show overlay on text-only posts: ${settings.showOnTextOnlyPosts ? 'ON' : 'OFF'} (click to toggle)`,
      () => {
        settings.showOnTextOnlyPosts = !settings.showOnTextOnlyPosts;
        GM_setValue('showOnTextOnlyPosts', settings.showOnTextOnlyPosts);
        location.reload();
      }
    );

    GM_registerMenuCommand(
      `Debug console logs: ${settings.debug ? 'ON' : 'OFF'} (click to toggle)`,
      () => {
        settings.debug = !settings.debug;
        GM_setValue('debug', settings.debug);
        location.reload();
      }
    );
  }

  registerMenuCommands();

  // ── Styles (no backdrop-filter to avoid Chromium GPU compositor blackouts) ──
  GM_addStyle(`
    #thdl-overlay-root {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 9999;
      overflow: hidden;
    }

    .thdl-overlay {
      position: fixed;
      top: 0;
      left: 0;
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(20, 20, 20, 0.9);
      color: #f5f5f5;
      border: 1px solid rgba(255, 255, 255, 0.2);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 12px;
      font-weight: 600;
      line-height: 1;
      cursor: pointer;
      user-select: none;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.28);
      will-change: transform;
      transition: background 0.15s ease, border-color 0.15s ease;
    }

    .thdl-overlay:hover {
      background: rgba(0, 0, 0, 0.98);
      border-color: rgba(255, 255, 255, 0.4);
    }

    .thdl-overlay.thdl-downloading {
      background: rgba(29, 78, 216, 0.95);
      border-color: rgba(147, 197, 253, 0.55);
      cursor: wait;
    }

    .thdl-overlay.thdl-done {
      background: rgba(21, 128, 61, 0.95);
      border-color: rgba(134, 239, 172, 0.55);
    }

    .thdl-overlay.thdl-error {
      background: rgba(185, 28, 28, 0.95);
      border-color: rgba(252, 165, 165, 0.55);
    }

    .thdl-overlay svg {
      width: 13px;
      height: 13px;
      flex-shrink: 0;
      display: block;
    }

    .thdl-count {
      font-variant-numeric: tabular-nums;
    }
  `);

  // ── Icons ───────────────────────────────────────────────────────────────────
  const ICON_DOWNLOAD = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"
         stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
      <polyline points="7 10 12 15 17 10"></polyline>
      <line x1="12" y1="15" x2="12" y2="3"></line>
    </svg>`;

  const ICON_CHECK = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
         stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12"></polyline>
    </svg>`;

  const ICON_ALERT = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"
         stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10"></circle>
      <line x1="12" y1="8" x2="12" y2="12"></line>
      <line x1="12" y1="16" x2="12.01" y2="16"></line>
    </svg>`;

  // ── Utilities ───────────────────────────────────────────────────────────────
  function getUrlPathKey(url) {
    try {
      return new URL(url).pathname;
    } catch {
      return url;
    }
  }

  function sanitizeFilenamePart(str) {
    return (
      String(str || 'unknown')
        .trim()
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
        .replace(/\s+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^\.+|\.+$/g, '') || 'unknown'
    );
  }

  function formatDateObj(d) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function formatLocalDate(isoString) {
    if (!isoString) return formatDateObj(new Date());
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return sanitizeFilenamePart(isoString.slice(0, 10));
    return formatDateObj(d);
  }

  function renderTemplate(template, vars) {
    return template.replace(/\{(\w+)\}/g, (_match, key) => {
      return key in vars ? sanitizeFilenamePart(vars[key]) : '';
    });
  }

  function getExtensionFromUrlOrMime(url, mimeType, fallbackExt = 'jpg') {
    if (mimeType) {
      const cleanMime = mimeType.split(';')[0].trim().toLowerCase();
      const mimeMap = {
        'image/jpeg': 'jpg',
        'image/jpg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'image/gif': 'gif',
        'image/avif': 'avif',
        'image/heic': 'heic',
        'video/mp4': 'mp4',
        'video/webm': 'webm',
        'video/quicktime': 'mov',
      };
      if (mimeMap[cleanMime]) return mimeMap[cleanMime];
    }
    try {
      const pathname = new URL(url).pathname;
      const m = pathname.match(/\.([a-zA-Z0-9]{2,5})$/);
      if (m) {
        const ext = m[1].toLowerCase();
        return ext === 'jpeg' ? 'jpg' : ext;
      }
    } catch {
      // ignore
    }
    return fallbackExt;
  }

  function decodeEfgParam(url) {
    try {
      const efg = new URL(url).searchParams.get('efg');
      if (!efg) return '';
      return atob(efg);
    } catch {
      return '';
    }
  }

  // ── Media Quality Scoring & On-Demand API Resolution ────────────────────────
  const videoCache = new Map();
  // One-time startup index of SSR <script type="application/json"> payloads
  // Maps post_id -> { videos: [...], imagesByKey: Map<string, ImageCandidate> }
  const ssrPostMediaCache = new Map();

  function getImageQualityScore(url, declaredWidth = 0) {
    let width = declaredWidth || 0;
    let isHdr = false;
    let isDownscaled = false;
    let formatRank = 2; // default jpeg

    try {
      const parsed = new URL(url);
      const stp = parsed.searchParams.get('stp') || '';
      if (stp.includes('dst-jpegr')) {
        isHdr = true;
        formatRank = 3;
      } else if (stp.includes('dst-jpg')) {
        formatRank = 2;
      } else if (stp.includes('dst-webp')) {
        formatRank = 1;
      }
      if (/(?:^|_)[sp]\d+x\d+(?:_|$)/.test(stp)) {
        isDownscaled = true;
      }
      if (!width) {
        const efgDecoded = decodeEfgParam(url);
        const m = efgDecoded.match(/xpids\.(\d+)/);
        if (m) width = parseInt(m[1], 10);
        if (/\.hdr\./i.test(efgDecoded)) isHdr = true;
      }
    } catch {
      // ignore
    }

    return { width, isHdr, isDownscaled, formatRank };
  }

  function compareImageCandidates(a, b) {
    // 1. Prefer unscaled originals over sNxN / pNxN resized variants when widths are equal or unknown
    if (a.width !== b.width) return b.width - a.width;
    if (a.isDownscaled !== b.isDownscaled) return a.isDownscaled ? 1 : -1;
    // 2. Prefer HDR (dst-jpegr with gain map) over SDR on equal width
    if (a.isHdr !== b.isHdr) return b.isHdr ? 1 : -1;
    // 3. Prefer JPEG over WebP on equal width
    return b.formatRank - a.formatRank;
  }

  function getImageMatchKey(url) {
    try {
      const parsed = new URL(url);
      const ck = parsed.searchParams.get('ig_cache_key');
      if (ck) return `ck:${ck.split('.')[0]}`;
      // Fallback: Instagram asset filename stem (e.g. "572723572_17899246860299640_..._n.jpg")
      const file = parsed.pathname.split('/').pop() || '';
      const stem = file.replace(/\.[^.]+$/, '');
      if (stem) return `stem:${stem}`;
      return `path:${parsed.pathname}`;
    } catch {
      return `url:${url}`;
    }
  }

  function pickBestVideoVersion(videoVersions) {
    if (!Array.isArray(videoVersions) || videoVersions.length === 0) return null;
    const valid = videoVersions.filter(
      (v) => v && typeof v.url === 'string' && v.url.startsWith('http')
    );
    if (valid.length === 0) return null;

    valid.sort((a, b) => {
      const areaA = (a.width || 0) * (a.height || 0);
      const areaB = (b.width || 0) * (b.height || 0);
      if (areaB !== areaA) return areaB - areaA;
      return (b.type === 101 ? 1 : 0) - (a.type === 101 ? 1 : 0);
    });
    return valid[0];
  }

  function pickBestCandidateImageObj(imageVersions2) {
    const candidates = imageVersions2?.candidates;
    if (!Array.isArray(candidates) || candidates.length === 0) return null;
    const scored = [];
    for (const c of candidates) {
      if (!c || typeof c.url !== 'string' || !c.url.startsWith('http')) continue;
      const q = getImageQualityScore(c.url, c.width || 0);
      scored.push({
        url: c.url,
        width: q.width || c.width || 0,
        height: c.height || 0,
        isHdr: q.isHdr,
        isDownscaled: q.isDownscaled,
        formatRank: q.formatRank,
      });
    }
    if (scored.length === 0) return null;
    scored.sort(compareImageCandidates);
    return scored[0];
  }

  function pickBestCandidateImage(imageVersions2) {
    return pickBestCandidateImageObj(imageVersions2)?.url || null;
  }

  function extractMediaFromPostObject(obj) {
    const videos = [];
    const images = [];

    if (Array.isArray(obj.carousel_media) && obj.carousel_media.length > 0) {
      for (const item of obj.carousel_media) {
        if (!item || typeof item !== 'object') continue;
        const bestImg = pickBestCandidateImageObj(item.image_versions2);
        if (bestImg) images.push(bestImg);
        const bestVid = pickBestVideoVersion(item.video_versions);
        if (bestVid) {
          videos.push({
            url: bestVid.url,
            width: bestVid.width || item.original_width || null,
            height: bestVid.height || item.original_height || null,
            type: bestVid.type ?? null,
            media_id: item.pk || item.id || null,
            cover_url: bestImg?.url || null,
          });
        }
      }
    }

    const directImg = pickBestCandidateImageObj(obj.image_versions2);
    if (directImg) images.push(directImg);

    const directVid = pickBestVideoVersion(obj.video_versions);
    if (directVid) {
      videos.push({
        url: directVid.url,
        width: directVid.width || obj.original_width || null,
        height: directVid.height || obj.original_height || null,
        type: directVid.type ?? null,
        media_id: obj.pk || obj.id || null,
        cover_url: directImg?.url || null,
      });
    }

    return { videos, images };
  }

  function extractVideosFromPostObject(obj) {
    return extractMediaFromPostObject(obj).videos;
  }

  function recordSsrPostMedia(code, { videos, images }) {
    if (!code) return;
    const entry = ssrPostMediaCache.get(code) || { videos: [], imagesByKey: new Map() };
    const seenVids = new Set(entry.videos.map((v) => getUrlPathKey(v.url)));
    for (const v of videos) {
      const k = getUrlPathKey(v.url);
      if (!seenVids.has(k)) {
        seenVids.add(k);
        entry.videos.push(v);
      }
    }
    for (const im of images) {
      const k = getImageMatchKey(im.url);
      const prev = entry.imagesByKey.get(k);
      if (!prev || compareImageCandidates(im, prev) < 0) {
        entry.imagesByKey.set(k, im);
      }
    }
    if (entry.videos.length > 0 || entry.imagesByKey.size > 0) {
      ssrPostMediaCache.set(code, entry);
    }
  }

  function indexJsonForPosts(root, targetCode = null) {
    if (!root || typeof root !== 'object') return;
    const stack = [root];
    const visited = new Set();

    while (stack.length > 0) {
      const node = stack.pop();
      if (!node || typeof node !== 'object' || visited.has(node)) continue;
      visited.add(node);

      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) {
          const item = node[i];
          if (item && typeof item === 'object') stack.push(item);
        }
        continue;
      }

      if (
        typeof node.code === 'string' &&
        node.code.length >= 5 &&
        node.code.length <= 32 &&
        (!targetCode || node.code === targetCode) &&
        (node.video_versions || node.carousel_media || node.image_versions2)
      ) {
        recordSsrPostMedia(node.code, extractMediaFromPostObject(node));
      }

      for (const key of Object.keys(node)) {
        const val = node[key];
        if (val && typeof val === 'object') stack.push(val);
      }
    }
  }

  function indexSsrScripts(doc = document, targetCode = null) {
    const scripts = doc.querySelectorAll('script[type="application/json"]');
    for (const s of scripts) {
      const text = s.textContent;
      if (!text) continue;
      if (targetCode && !text.includes(targetCode)) continue;
      if (!text.includes('video_versions') && !text.includes('image_versions2')) continue;
      try {
        indexJsonForPosts(JSON.parse(text), targetCode);
      } catch {
        // ignore
      }
    }
  }

  function scanDocScriptsForPostVideos(doc, postId) {
    indexSsrScripts(doc, postId);
    return ssrPostMediaCache.get(postId)?.videos || [];
  }

  function extractMediaFromReactFiber(domEl, targetPostId) {
    try {
      const rawEl = domEl.wrappedJSObject || domEl;
      const fiberKey = Object.keys(rawEl).find(
        (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
      );
      if (!fiberKey) return { videos: [], images: [] };

      let fiber = rawEl[fiberKey];
      let steps = 0;
      const foundVideos = [];
      const foundImages = [];
      const seenVid = new Set();

      while (fiber && steps < 45) {
        const props = fiber.memoizedProps;
        if (props && typeof props === 'object') {
          const candidates = [props.post, props.media, props.item, props.videoData, props];
          for (const cand of candidates) {
            if (!cand || typeof cand !== 'object') continue;
            if (targetPostId && cand.code && cand.code !== targetPostId) continue;

            const extracted = extractMediaFromPostObject(cand);
            for (const im of extracted.images) foundImages.push(im);
            for (const v of extracted.videos) {
              const key = getUrlPathKey(v.url);
              if (!seenVid.has(key)) {
                seenVid.add(key);
                foundVideos.push(v);
              }
            }

            for (const urlField of [
              'browser_native_hd_url',
              'browser_native_sd_url',
              'playable_url_quality_hd',
              'playable_url',
              'hd_src',
              'sd_src',
              'src',
            ]) {
              const u = cand[urlField];
              if (typeof u === 'string' && /^https?:\/\/.+\.(mp4|m4v|webm)/i.test(u)) {
                const key = getUrlPathKey(u);
                if (!seenVid.has(key)) {
                  seenVid.add(key);
                  foundVideos.push({
                    url: u,
                    width: null,
                    height: null,
                    type: null,
                    media_id: null,
                    cover_url: null,
                  });
                }
              }
            }
          }
        }
        if (foundVideos.length > 0 && foundImages.length > 0) break;
        fiber = fiber.return;
        steps++;
      }
      return { videos: foundVideos, images: foundImages };
    } catch {
      return { videos: [], images: [] };
    }
  }

  function parsePostHtmlForVideos(html, postId) {
    if (!html) return [];
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      return scanDocScriptsForPostVideos(doc, postId);
    } catch (err) {
      dbg('parsePostHtmlForVideos error:', err);
      return [];
    }
  }

  async function fetchPostPageVideos(postUrl, postId) {
    dbg(`fetchPostPageVideos: requesting ${postUrl} for ${postId}`);
    const htmlHeaders = {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    };

    // 1. Primary: same-origin native fetch with cookies + Accept: text/html so Meta returns full SSR JSON
    try {
      const resp = await fetch(postUrl, {
        method: 'GET',
        credentials: 'include',
        headers: htmlHeaders,
      });
      if (resp.ok) {
        const html = await resp.text();
        dbg(
          `fetchPostPageVideos (native): HTTP ${resp.status}, len=${html.length}, hasPostId=${html.includes(postId)}, hasVideoVersions=${html.includes('video_versions')}`
        );
        const vids = parsePostHtmlForVideos(html, postId);
        if (vids.length > 0) {
          dbg(`fetchPostPageVideos (native): found ${vids.length} video(s)`, vids);
          return vids;
        }
      }
    } catch (err) {
      dbg('fetchPostPageVideos (native) failed, falling back to GM_xmlhttpRequest:', err);
    }

    // 2. Fallback: GM_xmlhttpRequest with Accept: text/html
    return new Promise((resolve) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url: postUrl,
        headers: htmlHeaders,
        timeout: 15000,
        onload(resp) {
          const html = resp.responseText || '';
          dbg(
            `fetchPostPageVideos (GM): HTTP ${resp.status}, len=${html.length}, hasPostId=${html.includes(postId)}, hasVideoVersions=${html.includes('video_versions')}`
          );
          if (resp.status >= 200 && resp.status < 300 && html) {
            const vids = parsePostHtmlForVideos(html, postId);
            dbg(`fetchPostPageVideos (GM): found ${vids.length} video(s)`, vids);
            resolve(vids);
            return;
          }
          resolve([]);
        },
        onerror(err) {
          dbg('fetchPostPageVideos (GM) onerror:', err);
          resolve([]);
        },
        ontimeout() {
          dbg('fetchPostPageVideos (GM) ontimeout');
          resolve([]);
        },
      });
    });
  }

  async function resolveVideosOnDemand(postEl, postUrl, postId) {
    if (videoCache.has(postId)) return videoCache.get(postId);

    // 1. Check already-indexed SSR cache
    const ssrVids = ssrPostMediaCache.get(postId)?.videos || [];
    if (ssrVids.length > 0) {
      videoCache.set(postId, ssrVids);
      return ssrVids;
    }

    // 2. Direct non-blob <video src="https://...">
    const domVideoEls = Array.from(postEl.querySelectorAll('video'));
    const direct = [];
    const seen = new Set();
    for (const vidEl of domVideoEls) {
      const src =
        vidEl.getAttribute('src') || vidEl.querySelector('source')?.getAttribute('src') || '';
      if (src && /^https?:\/\//i.test(src)) {
        const key = getUrlPathKey(src);
        if (!seen.has(key)) {
          seen.add(key);
          direct.push({
            url: src,
            width: vidEl.videoWidth || null,
            height: vidEl.videoHeight || null,
            type: null,
            media_id: null,
            cover_url: null,
          });
        }
      }
    }
    if (direct.length > 0) {
      videoCache.set(postId, direct);
      return direct;
    }

    // 3. Embedded SSR <script type="application/json"> in current document
    const fromScripts = scanDocScriptsForPostVideos(document, postId);
    if (fromScripts.length > 0) {
      videoCache.set(postId, fromScripts);
      return fromScripts;
    }

    // 4. React Fiber on <video> elements, video cover <img>s, AND postEl itself
    const fiberTargets = [...domVideoEls, postEl];
    const fromFiber = [];
    for (const target of fiberTargets) {
      const res = extractMediaFromReactFiber(target, postId);
      if (res.images.length > 0 || res.videos.length > 0) {
        recordSsrPostMedia(postId, res);
      }
      for (const v of res.videos) {
        const key = getUrlPathKey(v.url);
        if (!seen.has(key)) {
          seen.add(key);
          fromFiber.push(v);
        }
      }
    }
    if (fromFiber.length > 0) {
      videoCache.set(postId, fromFiber);
      return fromFiber;
    }

    // 5. Fetch the post permalink HTML and parse its embedded SSR JSON
    const fromPage = await fetchPostPageVideos(postUrl, postId);
    if (fromPage.length > 0) {
      videoCache.set(postId, fromPage);
      return fromPage;
    }

    return [];
  }

  // ── Full-Quality Image Extraction ───────────────────────────────────────────
  function parseSrcset(srcset) {
    if (!srcset) return [];
    const entries = srcset.trim().split(/,\s*(?=https?:\/\/)/);
    const candidates = [];

    for (const raw of entries) {
      const part = raw.trim();
      if (!part) continue;
      const match = part.match(/^(\S+)(?:\s+(\d+(?:\.\d+)?)(w|x))?$/);
      if (!match) continue;
      candidates.push({
        url: match[1],
        value: match[2] ? parseFloat(match[2]) : 0,
        unit: match[3] || '',
      });
    }
    return candidates;
  }

  function isProfilePicture(img) {
    const alt = img.getAttribute('alt') || '';
    if (/profile picture/i.test(alt)) return true;

    const src = img.getAttribute('src') || '';
    if (/\/t51\.2885-19\//.test(src)) return true;

    const w = parseInt(img.getAttribute('width') || '0', 10);
    const h = parseInt(img.getAttribute('height') || '0', 10);
    if (w > 0 && h > 0 && w <= 64 && h <= 64) return true;

    return false;
  }

  function isVideoCoverImage(img) {
    const src = img.getAttribute('src') || '';
    const efgDecoded = decodeEfgParam(src);
    if (/video_additional_cover_frame|video_thumbnail|cover_frame/i.test(efgDecoded)) {
      return true;
    }
    if (!img.closest('picture')) {
      const parent = img.parentElement;
      if (
        parent &&
        (parent.querySelector('video') || parent.querySelector('[aria-label="Video player"]'))
      ) {
        return true;
      }
      if (img.getAttribute('aria-hidden') === 'true') {
        const grandParent = parent?.parentElement;
        if (
          grandParent &&
          (grandParent.querySelector('video') ||
            grandParent.querySelector('[aria-label="Video player"]'))
        ) {
          return true;
        }
      }
    }
    return false;
  }

  function getBestImageInfo(img) {
    const rawCandidates = [];

    // 1. Collect <picture> > <source srcset> candidates (where HDR dst-jpegr often lives!)
    const pictureEl = img.closest('picture');
    if (pictureEl) {
      for (const source of pictureEl.querySelectorAll('source[srcset]')) {
        rawCandidates.push(...parseSrcset(source.getAttribute('srcset') || ''));
      }
    }

    // 2. Collect img[srcset], img[src], and img.currentSrc
    rawCandidates.push(...parseSrcset(img.getAttribute('srcset') || ''));
    const srcAttr = img.getAttribute('src') || '';
    if (srcAttr) rawCandidates.push({ url: srcAttr, value: 0, unit: '' });
    if (img.currentSrc && img.currentSrc.startsWith('http')) {
      rawCandidates.push({ url: img.currentSrc, value: 0, unit: '' });
    }

    const attrWidth = parseInt(img.getAttribute('width') || '0', 10) || img.naturalWidth || 0;
    const height = parseInt(img.getAttribute('height') || '0', 10) || img.naturalHeight || 0;

    // Score & deduplicate candidates, preferring highest width -> unscaled -> HDR (dst-jpegr) -> JPEG
    const scoredByUrl = new Map();
    for (const c of rawCandidates) {
      if (!c.url || !c.url.startsWith('http')) continue;
      const declaredW = c.unit === 'w' && c.value > 0 ? Math.round(c.value) : 0;
      const q = getImageQualityScore(c.url, declaredW);
      const existing = scoredByUrl.get(c.url);
      const entry = {
        url: c.url,
        width: Math.max(q.width, declaredW, existing?.width || 0),
        isHdr: q.isHdr,
        isDownscaled: q.isDownscaled,
        formatRank: q.formatRank,
      };
      scoredByUrl.set(c.url, entry);
    }

    const scoredList = Array.from(scoredByUrl.values());
    scoredList.sort(compareImageCandidates);

    const best = scoredList[0];
    const bestUrl = best?.url || srcAttr || img.currentSrc || '';
    const bestWidth = Math.max(best?.width || 0, attrWidth);

    let igCacheKey = null;
    let isHdr = Boolean(best?.isHdr);
    try {
      const parsed = new URL(bestUrl);
      igCacheKey = parsed.searchParams.get('ig_cache_key');
      const stp = parsed.searchParams.get('stp') || '';
      if (stp.includes('dst-jpegr')) isHdr = true;
    } catch {
      // ignore
    }

    const availableWidths = Array.from(
      new Set(scoredList.map((s) => s.width).filter((w) => w > 0))
    ).sort((a, b) => b - a);

    return {
      kind: 'image',
      url: bestUrl,
      width: bestWidth || null,
      height: height || null,
      alt: img.getAttribute('alt') || '',
      is_hdr: isHdr,
      is_video_cover: isVideoCoverImage(img),
      ig_cache_key: igCacheKey,
      available_widths: availableWidths,
    };
  }

  // ── Lightweight Post Discovery (NO innerText, NO DOM mutations on React) ────
  function hasActionBar(el) {
    const svgs = el.querySelectorAll('div[role="button"] svg');
    if (svgs.length < 3) return false;
    for (const svg of svgs) {
      const titleAttr = svg.getAttribute('title') || '';
      if (/^(Like|Unlike|Reply|Repost|Share|Save)$/i.test(titleAttr.trim())) {
        return true;
      }
      const titleEl = svg.querySelector('title');
      if (titleEl && /^(Like|Unlike|Reply|Repost|Share|Save)$/i.test(titleEl.textContent.trim())) {
        return true;
      }
    }
    return false;
  }

  function findPostContainerFromPermalink(permalinkAnchor) {
    let el = permalinkAnchor.parentElement;
    let depth = 0;

    while (el && el !== document.body && depth < 12) {
      const postLinks = el.querySelectorAll('a[href*="/post/"] time[datetime]');
      if (postLinks.length > 1) {
        return hasActionBar(el) ? el : null;
      }
      if (hasActionBar(el)) return el;
      el = el.parentElement;
      depth++;
    }
    return null;
  }

  // Fast media count for overlay badge (avoids innerText / heavy parsing)
  function countPostMediaFast(postEl, postId) {
    const seenPaths = new Set();
    let imgCount = 0;
    let coverVidCount = 0;
    const imgs = postEl.querySelectorAll('img');
    for (const img of imgs) {
      if (isProfilePicture(img)) continue;
      const src = img.getAttribute('src') || '';
      if (!src || !/cdninstagram\.com|fbcdn\.net/i.test(src)) continue;
      const qIdx = src.indexOf('?');
      const pathKey = qIdx > 0 ? src.slice(0, qIdx) : src;
      if (seenPaths.has(pathKey)) continue;
      seenPaths.add(pathKey);
      imgCount++;
      if (isVideoCoverImage(img)) coverVidCount++;
    }
    const domVidCount = postEl.querySelectorAll('video').length;
    // Note: [data-instancekey*="vpuid"] wraps [aria-label="Video player"], so only match one of them
    const playerCount = postEl.querySelectorAll('[aria-label="Video player"]').length;
    const ssrVidCount = ssrPostMediaCache.get(postId)?.videos?.length || 0;
    const vidCount = Math.max(domVidCount, playerCount, coverVidCount, ssrVidCount);
    return { imgCount, vidCount };
  }

  function parsePermalinkInfo(permalinkEl) {
    const href = permalinkEl.getAttribute('href') || '';
    const match = href.match(/\/@([^/]+)\/post\/([^/?#]+)/);
    return {
      href,
      username: match ? match[1] : 'unknown',
      postId: match ? match[2] : 'unknown',
    };
  }

  // Full metadata extraction — ONLY called when user clicks Download
  function extractFullPostData(postEl) {
    const timeEl = postEl.querySelector('a[href*="/post/"] time[datetime]');
    const permalinkEl = timeEl
      ? timeEl.closest('a[href*="/post/"]')
      : postEl.querySelector('a[href*="/post/"]');
    if (!permalinkEl) return null;

    const { href, username, postId } = parsePermalinkInfo(permalinkEl);
    const postUrl = new URL(href, window.location.origin).href;
    const userUrl = `${window.location.origin}/@${username}`;

    const datetimeIso = timeEl ? timeEl.getAttribute('datetime') || '' : '';
    const dateTitle = timeEl ? timeEl.getAttribute('title') || '' : '';
    const dateText = timeEl ? (timeEl.textContent || '').trim() : '';
    const localDate = formatLocalDate(datetimeIso);

    let headerEl = permalinkEl;
    while (headerEl && headerEl.parentElement !== postEl) {
      headerEl = headerEl.parentElement;
    }

    const profileImg = postEl.querySelector(
      'img[alt*="profile picture" i], img[src*="t51.2885-19"]'
    );
    const profilePictureUrl = profileImg ? profileImg.getAttribute('src') || null : null;

    // Images (including video cover images, excluding profile pictures)
    const imgSet = new Set();
    for (const img of postEl.querySelectorAll('picture img')) imgSet.add(img);
    for (const img of postEl.querySelectorAll('img')) {
      const src = img.getAttribute('src') || '';
      if (/cdninstagram\.com|fbcdn\.net/i.test(src)) imgSet.add(img);
    }

    const seenImgKeys = new Set();
    const images = [];
    for (const img of imgSet) {
      if (isProfilePicture(img)) continue;
      const info = getBestImageInfo(img);
      if (!info.url) continue;
      const dedupeKey = info.ig_cache_key ? `ck:${info.ig_cache_key}` : `path:${getUrlPathKey(info.url)}`;
      if (seenImgKeys.has(dedupeKey)) continue;
      seenImgKeys.add(dedupeKey);
      images.push(info);
    }

    // Caption
    const captionParts = [];
    for (const span of postEl.querySelectorAll('span[dir="auto"]')) {
      if (headerEl && headerEl.contains(span)) continue;
      if (span.parentElement && span.parentElement.closest('span[dir="auto"]')) continue;
      if (span.closest('div[role="button"]')) continue;
      if (span.querySelector('time[datetime]')) continue;
      const text = (span.innerText || span.textContent || '').trim();
      if (!text || text === username) continue;
      captionParts.push(text);
    }
    const caption = captionParts.join('\n').trim();

    // Display name from photo alt text
    let displayName = null;
    for (const img of images) {
      const m = img.alt.match(/^Photo by (.+?) on /i);
      if (m && m[1]) {
        displayName = m[1].trim();
        break;
      }
    }

    // Engagement counts
    const engagement = {};
    for (const btn of postEl.querySelectorAll('div[role="button"]')) {
      const svg = btn.querySelector('svg');
      if (!svg) continue;
      const title = (svg.getAttribute('title') || svg.querySelector('title')?.textContent || '')
        .trim()
        .toLowerCase();
      if (!['like', 'unlike', 'reply', 'repost', 'share'].includes(title)) continue;
      const key = title === 'unlike' ? 'likes' : `${title}s`;
      const text = (btn.innerText || '').trim();
      if (text) engagement[key] = text;
    }

    const domVideoCount = postEl.querySelectorAll('video').length;

    return {
      username,
      display_name: displayName,
      user_url: userUrl,
      profile_picture_url: profilePictureUrl,
      post_id: postId,
      post_url: postUrl,
      date_local: localDate,
      date_utc: datetimeIso || null,
      date_title: dateTitle || null,
      date_text: dateText || null,
      caption,
      images,
      domVideoCount,
      engagement,
      source_page_url: window.location.href,
    };
  }

  // ── Download Engine ─────────────────────────────────────────────────────────
  function fetchBlobViaGM(url, timeoutMs = 60000) {
    const t0 = performance.now();
    dbg(`fetchBlobViaGM: start -> ${url.slice(0, 120)}...`);
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        responseType: 'blob',
        anonymous: true,
        timeout: timeoutMs,
        headers: { Referer: `${window.location.origin}/` },
        onload(resp) {
          const ms = Math.round(performance.now() - t0);
          dbg(`fetchBlobViaGM: HTTP ${resp.status} in ${ms}ms, size=${resp.response?.size || 0}`);
          if (resp.status >= 200 && resp.status < 300 && resp.response && resp.response.size > 0) {
            const contentType =
              (resp.responseHeaders || '')
                .split(/\r?\n/)
                .find((h) => /^content-type:/i.test(h))
                ?.split(':')[1]
                ?.trim() ||
              resp.response.type ||
              '';
            resolve({ blob: resp.response, contentType });
          } else {
            reject(new Error(`HTTP ${resp.status} for ${url}`));
          }
        },
        onerror(err) {
          reject(new Error(`Network error fetching ${url}: ${err?.error || 'unknown'}`));
        },
        ontimeout() {
          reject(new Error(`Timeout fetching ${url}`));
        },
      });
    });
  }

  function stripHdrDisableParam(url) {
    // Threads appends &se=-1 to feed carousel dst-jpegr URLs (after &oe=), which tells
    // the CDN to strip the Ultra HDR gain map. Removing se=-1 restores the full HDR file.
    try {
      const parsed = new URL(url);
      if (parsed.searchParams.get('se') === '-1') {
        parsed.searchParams.delete('se');
        return parsed.toString();
      }
    } catch {
      // ignore
    }
    return null;
  }

  async function fetchBlob(url, timeoutMs = 60000) {
    const hdrUrl = stripHdrDisableParam(url);
    if (hdrUrl) {
      dbg(`Stripped &se=-1 for full HDR: ${hdrUrl.slice(0, 120)}...`);
      try {
        const res = await fetchBlobSingle(hdrUrl, timeoutMs);
        return { ...res, finalUrl: hdrUrl };
      } catch (hdrErr) {
        dbg('Fetching without &se=-1 failed, falling back to original URL:', hdrErr);
      }
    }
    const res = await fetchBlobSingle(url, timeoutMs);
    return { ...res, finalUrl: url };
  }

  async function fetchBlobSingle(url, timeoutMs = 60000) {
    const t0 = performance.now();
    dbg(`fetchBlob: start -> ${url.slice(0, 120)}...`);
    try {
      const resp = await fetch(url, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        referrer: `${window.location.origin}/`,
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${url}`);
      const blob = await resp.blob();
      if (!blob || blob.size === 0) throw new Error(`Empty response for ${url}`);
      const contentType = resp.headers.get('content-type') || blob.type || '';
      dbg(`fetchBlob: OK in ${Math.round(performance.now() - t0)}ms, size=${blob.size}, type=${contentType}`);
      return { blob, contentType };
    } catch (err) {
      dbg('fetchBlob native failed, falling back to GM_xmlhttpRequest:', err);
      return fetchBlobViaGM(url, timeoutMs);
    }
  }

  function saveBlob(blob, filename) {
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    a.style.display = 'none';
    a.addEventListener('click', (e) => e.stopPropagation(), { once: true });
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Revoke after a safe delay without blocking the download loop
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
  }

  // Remember status per postId across virtualized scroll unmount/remount
  const postStatusById = new Map();

  async function downloadPost(postEl, overlayEl, postId) {
    const curState = postStatusById.get(postId);
    if (curState?.state === 'downloading') return;

    const setState = (state, icon, label, title) => {
      postStatusById.set(postId, { state, icon, label, title });
      applyOverlayState(overlayEl, state, icon, label, title);
    };

    setState('downloading', ICON_DOWNLOAD, 'Starting…', 'Downloading…');

    const data = extractFullPostData(postEl);
    if (!data) {
      setState('error', ICON_ALERT, 'Error', 'Could not extract post data');
      return;
    }

    // Pull any higher-resolution or HDR image_versions2 candidates from SSR cache or React Fiber
    if (!ssrPostMediaCache.has(data.post_id)) {
      indexSsrScripts(document, data.post_id);
      const fiberMedia = extractMediaFromReactFiber(postEl, data.post_id);
      if (fiberMedia.images.length > 0 || fiberMedia.videos.length > 0) {
        recordSsrPostMedia(data.post_id, fiberMedia);
      }
    }

    const cachedMedia = ssrPostMediaCache.get(data.post_id);
    if (cachedMedia && cachedMedia.imagesByKey.size > 0) {
      for (const imgInfo of data.images) {
        const key = getImageMatchKey(imgInfo.url);
        const apiCand = cachedMedia.imagesByKey.get(key);
        if (!apiCand) continue;
        const domScore = getImageQualityScore(imgInfo.url, imgInfo.width || 0);
        if (compareImageCandidates(apiCand, domScore) < 0) {
          dbg(`Upgrading image ${key} from DOM (${domScore.width}w, hdr=${domScore.isHdr}) -> API (${apiCand.width}w, hdr=${apiCand.isHdr})`);
          imgInfo.url = apiCand.url;
          if (apiCand.width) imgInfo.width = apiCand.width;
          if (apiCand.height) imgInfo.height = apiCand.height;
          imgInfo.is_hdr = apiCand.isHdr;
        }
      }
    }

    const videoCoverCount = data.images.filter((im) => im.is_video_cover).length;
    const expectedVideoCount = Math.max(
      data.domVideoCount,
      videoCoverCount,
      cachedMedia?.videos?.length || 0
    );

    dbg('Extracted post data:', {
      username: data.username,
      post_id: data.post_id,
      images: data.images.length,
      domVideoCount: data.domVideoCount,
      videoCoverCount,
      expectedVideoCount,
    });

    let videos = [];
    if (expectedVideoCount > 0) {
      setState('downloading', ICON_DOWNLOAD, 'Resolving…', 'Resolving full-quality video URL…');
      videos = await resolveVideosOnDemand(postEl, data.post_url, data.post_id);
      if (videos.length === 0) {
        // Keep placeholders so failures are reported in badge & JSON
        for (let i = 0; i < expectedVideoCount; i++) {
          videos.push({ url: null, width: null, height: null, cover_url: null });
        }
      }
    }

    const totalImages = data.images.length;
    const totalVideos = videos.length;
    const totalMedia = totalImages + totalVideos;
    const padWidth = Math.max(2, String(totalMedia).length);

    const downloadedImagesMeta = [];
    const downloadedVideosMeta = [];
    let successImages = 0;
    let successVideos = 0;
    let failCount = 0;
    let mediaIndex = 0;

    try {
      for (let i = 0; i < totalImages; i++) {
        mediaIndex++;
        const imgInfo = data.images[i];
        const indexStr = String(mediaIndex).padStart(padWidth, '0');
        setState('downloading', ICON_DOWNLOAD, `${mediaIndex}/${totalMedia}`, `Downloading ${mediaIndex}/${totalMedia}…`);

        try {
          const { blob, contentType, finalUrl } = await fetchBlob(imgInfo.url);
          const ext = getExtensionFromUrlOrMime(finalUrl, contentType, 'jpg');
          const baseName = renderTemplate(settings.filenameTemplate, {
            username: data.username,
            date: data.date_local,
            post_id: data.post_id,
            index: indexStr,
          });
          const filename = `${baseName}.${ext}`;

          saveBlob(blob, filename);
          successImages++;
          dbg(`Saved image ${mediaIndex}/${totalMedia}: ${filename}`);

          downloadedImagesMeta.push({
            index: mediaIndex,
            filename,
            url: finalUrl,
            width: imgInfo.width,
            height: imgInfo.height,
            file_size_bytes: blob.size,
            mime_type: contentType || blob.type || null,
            is_hdr: imgInfo.is_hdr,
            is_video_cover: Boolean(imgInfo.is_video_cover),
            alt: imgInfo.alt,
            available_widths: imgInfo.available_widths,
          });
        } catch (err) {
          failCount++;
          console.error(`[ThreadsDL] Failed image ${mediaIndex}/${totalMedia}:`, err);
          downloadedImagesMeta.push({
            index: mediaIndex,
            filename: null,
            url: imgInfo.url,
            width: imgInfo.width,
            height: imgInfo.height,
            is_hdr: imgInfo.is_hdr,
            is_video_cover: Boolean(imgInfo.is_video_cover),
            alt: imgInfo.alt,
            error: String(err?.message || err),
          });
        }
      }

      for (let i = 0; i < totalVideos; i++) {
        mediaIndex++;
        const vidInfo = videos[i];
        const indexStr = String(mediaIndex).padStart(padWidth, '0');
        setState('downloading', ICON_DOWNLOAD, `${mediaIndex}/${totalMedia}`, `Downloading ${mediaIndex}/${totalMedia}…`);

        if (!vidInfo.url) {
          failCount++;
          console.error(`[ThreadsDL] Could not resolve MP4 URL for video ${i + 1} of ${data.post_id}`);
          downloadedVideosMeta.push({
            index: mediaIndex,
            filename: null,
            url: null,
            width: vidInfo.width,
            height: vidInfo.height,
            cover_url: vidInfo.cover_url,
            error: 'Could not resolve direct video URL',
          });
          continue;
        }

        try {
          const { blob, contentType } = await fetchBlob(vidInfo.url);
          const ext = getExtensionFromUrlOrMime(vidInfo.url, contentType, 'mp4');
          const baseName = renderTemplate(settings.filenameTemplate, {
            username: data.username,
            date: data.date_local,
            post_id: data.post_id,
            index: indexStr,
          });
          const filename = `${baseName}.${ext}`;

          saveBlob(blob, filename);
          successVideos++;
          dbg(`Saved video ${mediaIndex}/${totalMedia}: ${filename}`);

          downloadedVideosMeta.push({
            index: mediaIndex,
            filename,
            url: vidInfo.url,
            width: vidInfo.width,
            height: vidInfo.height,
            file_size_bytes: blob.size,
            mime_type: contentType || blob.type || null,
            cover_url: vidInfo.cover_url,
          });
        } catch (err) {
          failCount++;
          console.error(`[ThreadsDL] Failed video ${mediaIndex}/${totalMedia}:`, err);
          downloadedVideosMeta.push({
            index: mediaIndex,
            filename: null,
            url: vidInfo.url,
            width: vidInfo.width,
            height: vidInfo.height,
            cover_url: vidInfo.cover_url,
            error: String(err?.message || err),
          });
        }
      }

      const totalSuccess = successImages + successVideos;
      if (settings.downloadJson) {
        const sidecar = {
          username: data.username,
          display_name: data.display_name,
          user_url: data.user_url,
          profile_picture_url: data.profile_picture_url,
          post_id: data.post_id,
          post_url: data.post_url,
          date: data.date_local,
          date_utc: data.date_utc,
          date_title: data.date_title,
          date_text: data.date_text,
          caption: data.caption,
          image_count: totalImages,
          video_count: totalVideos,
          downloaded_image_count: successImages,
          downloaded_video_count: successVideos,
          failed_media_count: failCount,
          engagement: data.engagement,
          source_page_url: data.source_page_url,
          downloaded_at: new Date().toISOString(),
          images: downloadedImagesMeta,
          videos: downloadedVideosMeta,
        };

        const jsonBaseName = renderTemplate(settings.jsonTemplate, {
          username: data.username,
          date: data.date_local,
          post_id: data.post_id,
        });
        const jsonFilename = `${jsonBaseName}.json`;
        const jsonBlob = new Blob([JSON.stringify(sidecar, null, 2)], {
          type: 'application/json;charset=utf-8',
        });

        saveBlob(jsonBlob, jsonFilename);
        dbg(`Saved sidecar JSON: ${jsonFilename}`);
      }

      const summaryParts = [];
      if (totalImages > 0) summaryParts.push(`${successImages}/${totalImages} image(s)`);
      if (totalVideos > 0) summaryParts.push(`${successVideos}/${totalVideos} video(s)`);
      const summaryText = summaryParts.join(', ') || '0 media';

      if (failCount === 0) {
        const label = totalMedia > 0 ? `${totalSuccess}/${totalMedia}` : 'JSON';
        setState(
          'done',
          ICON_CHECK,
          label,
          `Downloaded ${summaryText}${settings.downloadJson ? ' + sidecar JSON' : ''}. Click to download again.`
        );
      } else {
        setState(
          'error',
          ICON_ALERT,
          `${totalSuccess}/${totalMedia}`,
          `Downloaded ${summaryText} (${failCount} failed). Check console & click to retry.`
        );
      }
    } catch (err) {
      console.error('[ThreadsDL] Download error:', err);
      setState('error', ICON_ALERT, `${successImages + successVideos}/${totalMedia}`, 'Download error (see console)');
    }
  }

  // ── Detached Overlay Layer (NEVER mutates React's DOM tree) ─────────────────
  let overlayRoot = null;
  // Map of active postEl -> { button, postId, username, imgCount, vidCount }
  const activeOverlays = new Map();

  function ensureOverlayRoot() {
    if (overlayRoot && overlayRoot.isConnected) return overlayRoot;
    overlayRoot = document.createElement('div');
    overlayRoot.id = 'thdl-overlay-root';
    document.documentElement.appendChild(overlayRoot);
    return overlayRoot;
  }

  function formatMediaBadgeLabel(imgCount, vidCount) {
    const parts = [];
    if (imgCount > 0) parts.push(imgCount === 1 ? '1 img' : `${imgCount} imgs`);
    if (vidCount > 0) parts.push(vidCount === 1 ? '1 vid' : `${vidCount} vids`);
    return parts.length > 0 ? parts.join(' · ') : 'JSON';
  }

  function applyOverlayState(button, state, iconSvg, text, title) {
    button.classList.remove('thdl-downloading', 'thdl-done', 'thdl-error');
    if (state === 'downloading') button.classList.add('thdl-downloading');
    if (state === 'done') button.classList.add('thdl-done');
    if (state === 'error') button.classList.add('thdl-error');
    button.innerHTML = `${iconSvg}<span class="thdl-count">${text}</span>`;
    if (title) button.title = title;
  }

  function positionOverlays() {
    const vh = window.innerHeight;
    const vw = window.innerWidth;

    for (const [postEl, entry] of activeOverlays.entries()) {
      if (!postEl.isConnected) {
        entry.button.remove();
        activeOverlays.delete(postEl);
        continue;
      }

      const rect = postEl.getBoundingClientRect();
      // Hide if post is completely off-screen or collapsed
      if (rect.width === 0 || rect.height === 0 || rect.bottom < 0 || rect.top > vh) {
        entry.button.style.display = 'none';
        continue;
      }

      entry.button.style.display = 'inline-flex';
      const btnWidth = entry.button.offsetWidth || 72;
      const x = Math.min(vw - btnWidth - 8, Math.round(rect.right - btnWidth - 44));
      const y = Math.round(rect.top + 6);
      entry.button.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
  }

  function scanPosts() {
    if (!document.body) return;
    const root = ensureOverlayRoot();

    const times = document.querySelectorAll('a[href*="/post/"] time[datetime]');
    const seenPosts = new Set();

    for (const timeEl of times) {
      const anchor = timeEl.closest('a[href*="/post/"]');
      if (!anchor) continue;

      const postEl = findPostContainerFromPermalink(anchor);
      if (!postEl || seenPosts.has(postEl)) continue;
      seenPosts.add(postEl);

      const { username, postId } = parsePermalinkInfo(anchor);
      const { imgCount, vidCount } = countPostMediaFast(postEl, postId);
      const totalCount = imgCount + vidCount;

      if (totalCount === 0 && !settings.showOnTextOnlyPosts) {
        const existing = activeOverlays.get(postEl);
        if (existing) {
          existing.button.remove();
          activeOverlays.delete(postEl);
        }
        continue;
      }

      let entry = activeOverlays.get(postEl);
      if (!entry) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'thdl-overlay';
        button.style.display = 'none';

        button.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          downloadPost(postEl, button, postId);
        });

        root.appendChild(button);
        entry = { button, postId, username, imgCount: -1, vidCount: -1 };
        activeOverlays.set(postEl, entry);
      }

      const savedStatus = postStatusById.get(postId);
      if (savedStatus) {
        applyOverlayState(
          entry.button,
          savedStatus.state,
          savedStatus.icon,
          savedStatus.label,
          savedStatus.title
        );
      } else if (entry.imgCount !== imgCount || entry.vidCount !== vidCount) {
        entry.imgCount = imgCount;
        entry.vidCount = vidCount;
        const label = formatMediaBadgeLabel(imgCount, vidCount);
        const descParts = [];
        if (imgCount > 0) descParts.push(`${imgCount} image${imgCount === 1 ? '' : 's'}`);
        if (vidCount > 0) descParts.push(`${vidCount} video${vidCount === 1 ? '' : 's'}`);
        const title =
          totalCount > 0
            ? `Download ${descParts.join(' + ')}${settings.downloadJson ? ' + sidecar JSON' : ''} (@${username} / ${postId})`
            : `Download sidecar JSON (@${username} / ${postId})`;
        applyOverlayState(entry.button, 'idle', ICON_DOWNLOAD, label, title);
      }
    }

    // Prune overlays whose posts disappeared
    for (const [postEl, entry] of activeOverlays.entries()) {
      if (!seenPosts.has(postEl) || !postEl.isConnected) {
        entry.button.remove();
        activeOverlays.delete(postEl);
      }
    }

    positionOverlays();
  }

  // ── Lightweight Event Scheduling ────────────────────────────────────────────
  let posRaf = 0;
  function schedulePosition() {
    if (posRaf) return;
    posRaf = requestAnimationFrame(() => {
      posRaf = 0;
      positionOverlays();
    });
  }

  let scanTimer = 0;
  function scheduleScanDebounced() {
    if (scanTimer) return;
    scanTimer = window.setTimeout(() => {
      scanTimer = 0;
      scanPosts();
    }, 350);
  }

  window.addEventListener('scroll', schedulePosition, { passive: true, capture: true });
  window.addEventListener('resize', schedulePosition, { passive: true });

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.target && (m.target === overlayRoot || overlayRoot?.contains(m.target))) continue;
      if (m.addedNodes.length > 0 || m.removedNodes.length > 0) {
        scheduleScanDebounced();
        return;
      }
    }
  });

  if (document.body) {
    indexSsrScripts(document);
    observer.observe(document.body, { childList: true, subtree: true });
    scanPosts();
  }
})();
