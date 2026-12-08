# Threads Post Downloader — Version History & Technical Notes

Script: [`threads_downloader.user.js`](./threads_downloader.user.js)

---

## Version History

### v2.1.2 — Fix Video Double-Counting & Feed Video Resolution
- **Fixed**: `countPostMediaFast()` was matching both `[data-instancekey*="vpuid"]` and its child `[aria-label="Video player"]`, causing single-video posts to show `2 vids`. Now matches only `[aria-label="Video player"]`.
- **Fixed**: `fetchPostPageVideos()` now uses same-origin native `fetch(postUrl, { credentials: 'include', headers: { Accept: 'text/html,...' } })` (with `GM_xmlhttpRequest` + `Accept: text/html` fallback) so Threads returns the full SSR HTML with `video_versions` when downloading scrolled feed posts without having to open the post first.

### v2.1.1 — Full Ultra HDR Preservation (`&se=-1` Fix)
- **Fixed**: Stripped `&se=-1` from image URLs in `fetchBlob()` before downloading, restoring the full Ultra HDR JPEG gain map so downloaded files match right-clicking and saving the full-screen lightbox image.
- **Fallback**: Automatically falls back to the original URL with `&se=-1` if the CDN ever rejects the stripped URL, and records the actual `finalUrl` in the sidecar JSON.

### v2.1.0 — Unmounted Carousel Video Detection & HDR Candidate Ranking
- **Fixed**: Video posts where `<video>` is not yet mounted in the DOM (e.g., off-screen or unplayed carousel slides) are now detected in both the overlay badge count and the download pipeline.
  - `countPostMediaFast()` now takes the max of `<video>` elements, `[aria-label="Video player"]` / `vpuid` containers, video cover `<img>` frames, and a one-time startup SSR `<script type="application/json">` index (`ssrPostMediaCache`).
  - `resolveVideosOnDemand()` now also walks React Fiber on `postEl` itself (not only mounted `<video>` elements) before falling back to fetching the post permalink HTML.
- **Improved**: Image candidate selection now inspects `<picture> > <source srcset>` in addition to `img[srcset]`, `img[src]`, and `img.currentSrc`, and upgrades DOM image URLs against higher-resolution or HDR `image_versions2.candidates` from SSR JSON / React Fiber.
- **Ranking**: Candidates are prioritized by highest width → unscaled original (`e35` without `sNxN`/`pNxN`) → HDR (`dst-jpegr`) over SDR (`dst-jpg`) → JPEG over WebP.

### v2.0.0 — Detached Overlay Architecture (Black-Screen Scroll Fix)
- **Fixed**: Resolved an issue where scrolling Threads with the script enabled caused posts or the entire page to turn solid black despite normal browser RAM usage.
- **Architecture overhaul**:
  - Moved all overlay pills into a single detached `<div id="thdl-overlay-root">` on `document.documentElement` (completely outside React's DOM tree) and positioned visible pills with `translate3d` on `requestAnimationFrame`.
  - Removed `backdrop-filter: blur(8px)` in favor of a solid translucent pill (`rgba(20, 20, 20, 0.9)`).
  - Removed `@run-at document-start` `fetch` / `XMLHttpRequest` monkey-patching and returned to `@run-at document-idle`, resolving video URLs strictly on-demand when clicking Download.
  - Replaced continuous `extractPostData()` calls during scroll with a debounced (350ms), zero-reflow `countPostMediaFast()` scanner (no `innerText`, no `setInterval`).
  - Persisted in-session download status (`✓ N/N`) per `post_id` across virtualized feed unmounts/remounts.

### v1.1.5 — Removed `setTimeout` Sleep from Download Loop
- **Fixed**: Removed `await sleep(200)` between sequential downloads because `setTimeout` inside Threads' page context stalled indefinitely after the first file. Natural network latency from sequential `await fetchBlob(...)` calls provides sufficient pacing without relying on timers.

### v1.1.4 — Native Timer Capture & Click Isolation
- Captured `window.setTimeout` / `clearTimeout` at `document-start` and added `e.stopPropagation()` on the synthetic `<a download>` element so Threads' document-level SPA router does not intercept download clicks.

### v1.1.3 — Debug Logging
- Added timestamped `[ThreadsDL ...]` console diagnostics (toggleable via Violentmonkey menu) across post extraction, video resolution, `fetchBlob`, and `saveBlob` to isolate hangs.

### v1.1.2 — Native `fetch` + Same-Origin `<a download>` Engine
- **Fixed**: Replaced `GM_xmlhttpRequest` (primary) and `GM_download` on `blob:` URLs with native `fetch(url, { method: 'GET', mode: 'cors', credentials: 'omit' })` + same-origin `<a download>` on the `blob:` URL.
- Added `anonymous: true` and 60s timeout to the `GM_xmlhttpRequest` fallback, and a 15s timeout to `fetchPostPageVideos()`.

### v1.1.1 — Include Video Cover Images
- Kept video cover/poster `<img>` frames in the downloaded `images` list (instead of filtering them out) and tagged each image entry in the sidecar JSON with `"is_video_cover": true/false`.

### v1.1.0 — Video Download Support
- Added 4-layer full-quality MP4 resolution (`video_versions` sorted by resolution, preferring primary progressive MP4 `type: 101` with audio) to handle Threads' MSE `blob:` `<video>` elements.
- Updated the overlay badge to show combined counts (`1 img · 1 vid`, `3 imgs · 2 vids`) and log video metadata under `videos` in the sidecar JSON.

### v1.0.0 — Initial Release
- Top-right post overlay displaying image count and live download progress (`3/8` → `✓ 8/8`).
- Full-quality image extraction via `srcset` parsing (avoiding low-res `sizes="245px"` thumbnails in `currentSrc`), excluding profile pictures (`t51.2885-19`), deduplicating by `ig_cache_key`.
- Configurable filename templates (`{username}_{date}_{post_id}_{index}.{ext}` and `{username}_{date}_{post_id}.json`) and rich sidecar JSON metadata export.

---

## Technical Deep-Dive & Key Insights

### 1. Ultra HDR (`dst-jpegr`) Images & the `&se=-1` Gain Map Parameter
**Symptom**: On certain photos (specifically HDR uploads), files downloaded by the script were noticeably smaller than right-clicking the fully loaded image in Threads' lightbox and choosing *Save Image As...*, and lacked HDR brightness—even though the sidecar JSON already showed `stp=dst-jpegr_e35_tt6`, `width: 1440`, and `is_hdr: true`.

**Root Cause**:
Comparing the feed carousel URL against the full-screen lightbox URL revealed a single extra query parameter appended at the very end of the feed URL, **after** `&oe=...`:
- **Feed carousel URL (SDR, gain map stripped)**:
  `...&stp=dst-jpegr_e35_tt6&...&oh=...&oe=6B15C432&se=-1`
- **Lightbox URL (Full Ultra HDR with gain map)**:
  `...&stp=dst-jpegr_e35_tt6&...&oh=...&oe=6B15FC72`

On Instagram/Threads CDN (`scontent-*.cdninstagram.com`):
- `stp=dst-jpegr_e35_tt6` requests an **Ultra HDR JPEG (ISO 21496-1)**—a standard JPEG base image paired with an embedded secondary **HDR Gain Map** inside the MPF container + XMP `hdrgm:` metadata.
- Appending **`&se=-1`** instructs the CDN to strip/disable the HDR gain map (used by Threads in feed carousels to avoid blinding HDR thumbnails while scrolling and to save bandwidth).
- Because `&oh=...&oe=...` are the trailing signed HMAC parameters, `&se=-1` is appended **outside** the URL signature. Removing `se=-1` is accepted by the CDN and returns the full Ultra HDR file with the gain map intact (typically 20–50% larger).

**Note on Color Profile (`sRGB IEC61966-2.1`)**:
macOS Finder / Preview Inspector still reports `sRGB IEC61966-2.1` (or Display P3) for Ultra HDR JPEGs because that is the color profile of the SDR base layer. True HDR rendering comes from the embedded gain map, which is present once `&se=-1` is stripped.

---

### 2. Threads Video URLs (`blob:` MSE & Lazy Carousel Mounting)
- **MSE `blob:` URLs**: Threads renders `<video src="blob:https://www.threads.com/...">` backed by Media Source Extensions (DASH). Those `blob:` URLs cannot be fetched directly. Progressive MP4s (with muxed video + audio) live in `video_versions` inside Threads' embedded SSR `<script type="application/json">` payloads, React Fiber props, or the post's permalink HTML.
- **Unmounted `<video>` tags**: In carousel posts, off-screen or unplayed video slides often render only a cover `<img>` (whose base64-encoded `efg` query param contains `video_additional_cover_frame` or `video_thumbnail`) without mounting a `<video>` element. Counting cover frames and indexing SSR JSON once on startup ensures videos are always counted and resolved even before a slide is played.

---

### 3. Avoiding Black-Screen Crashes During Scroll
Four anti-patterns caused Threads to go solid black during scrolling (even with normal RAM usage):
1. **Mutating React's virtualized DOM**: Appending buttons or classes directly into Threads' post containers can break React's reconciliation when virtualized feed items unmount/recycle. Solution: render all overlays in a single detached `#thdl-overlay-root` on `document.documentElement`.
2. **`backdrop-filter: blur(...)` layer exhaustion**: Stacking many `backdrop-filter` compositor layers in a scrolling feed can exhaust Chromium's macOS GPU tile budget and black out the viewport. Solution: use a solid translucent background without `backdrop-filter`.
3. **Cloning streaming GraphQL `fetch` responses**: `res.clone().text()` on Meta's incremental/streaming GraphQL responses can stall Relay feed delivery. Solution: do not monkey-patch `fetch`/`XHR`; resolve media metadata on-demand on click.
4. **Synchronous layout thrashing**: Reading `innerText` across every post on every `MutationObserver` tick forces full-page reflows while scrolling. Solution: debounce scans (350ms) and only run full DOM text/metadata extraction when the user clicks Download.

---

### 4. Violentmonkey Download Pitfalls
- Passing large `blob:` URLs to `GM_download()` in Violentmonkey can hang indefinitely waiting for `onload` due to extension IPC marshalling.
- Fetching with native `fetch(url, { method: 'GET', mode: 'cors', credentials: 'omit' })` and saving via a same-origin `<a download>` (with `e.stopPropagation()` so Threads' SPA router ignores the click) is fast, non-blocking, and works reliably for both images and large MP4 videos.
