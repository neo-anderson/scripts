// ==UserScript==
// @name        Google Flow Auto-Upscaler
// @namespace   Violentmonkey Scripts
// @match       https://flow.google.com/*
// @match       https://flow.google.com/project/*
// @match       https://labs.google/fx/tools/flow/project/*
// @grant       none
// @version     2.8.20
// ==/UserScript==

// --- VERSION LOG ---
// v2.8.20: Floating Viewport-Locked Delete Button on Single-Image (/edit/) Pages
//   - Moves the delete button on single-image (/edit/<id>) pages to float on the right border of the window (right: 10px, vertically centered).
//   - Anchors position and inverse scale to window.visualViewport so even under heavy trackpad pinch-zoom, browser zoom, or canvas zoom, the delete button stays pinned to the right window border.
// v2.8.19: Fix "Moved to Trash" Toast Blocker Clicking Undo
//   - Fixed a bug in processTrashSnackbar where querying button[matsnackbaraction] matched and clicked the snackbar's "Undo" action button, which undid the trash action and restored images to the root of the Flow project.
//   - Now strictly hides the snackbar overlay visually via CSS without clicking any action button on the toast.
// v2.8.18: Batch-by-Batch Metadata & Image Collection Engine
//   - Processes visible generation batches (.batch-container) one batch at a time instead of loose unhydrated tiles.
//   - Scrolls partially cut-off batches into view and waits until all tile slots (flow-image-tile / flow-tile-container) in the batch hydrate their mediaId and prompt before collecting IDs.
//   - Extracts batch metadata and builds 1K/2K JSON sidecar payloads once per batch, then writes sidecars for all image IDs in the batch in one go.
//   - Added 120ms download micro-pacing between sidecar/source downloads so Chromium/Brave never drops back-to-back programmatic downloads.
//   - Fixed double-scrolling in performScrollStep (removed conflicting scrollTop += step + scrollBy smooth) and slowed viewport advance settle time to 1200ms.
// v2.8.17: Robust Incremental Auto-Scroll Engine
//   - Fixed a critical scrolling bug where Math.abs(currentTop - lastScrollTop) < 3 evaluated to true on the first scroll, causing an immediate jump to maxScroll and premature termination.
//   - Replaced fragile bottom-detection jumping with multi-target incremental step scrolling across window, CDK virtual scroll viewports, and parent containers.
//   - Added 900ms DOM rendering settle time after each viewport advance to allow Angular CDK virtual scroll to reliably mount incoming rows.
// v2.8.16: Dynamic UI Linkage for Resolution & Metadata Controls
//   - Disables and visually dims the 'Metadata only' checkbox when neither 1K nor 2K is enabled, showing a tooltip explaining that sidecars require a target resolution.
//   - Re-enables the metadata checkbox whenever 1K or 2K is checked.
//   - Automatically syncs action button labels to clearly indicate current operating mode (e.g. Sources Only, Meta & Sources, Metadata Only, or Full Download).
// v2.8.15: Unique Source Images Download & Zero-Delay Metadata/Source Export
//   - Added 'Download unique sources' option in the control panel to automatically download original ingredient/source images (named GoogleFlow_Source_<UUID>.jpg).
//   - Deduplicates sources in-memory across the session so each unique source image is downloaded only once.
//   - Removed artificial sleep delays between metadata sidecar saves and source image downloads for instantaneous, rapid export.
//   - Supports running sources-only, metadata-only, or combined with 1K/2K downloads.
// v2.8.14: Source Image ID Extraction & Metadata Only Mode
//   - Extracts source/ingredient image UUIDs from .ingredients-list / flow-ingredient-chip and includes "3.Source: <id1>, <id2>..." in the JSON sidecar notes.
//   - Added 'Metadata only (save JSON sidecars only)' mode to export .json sidecars for selected or continuous images without downloading binary image files.
// v2.8.13: "Moved to Trash" Toast Blocker Toggle
//   - Added a persistent toggle in the floating control panel: 'Block "Moved to trash" toast' (enabled by default).
//   - Uses a MutationObserver + CSS overlay suppression to instantly hide and auto-dismiss Angular Material trash snackbars.
// v2.8.12: 10s Idle Completion Safeguard & Occlusion Resilience
//   - Added 10-second idle completion safeguard: if no new unprocessed images appear in the DOM for 10 seconds, the runner finishes automatically and flags completion as successful.
//   - Shows live countdown on the status card while searching/checking the collection boundary.
//   - Added automatic context-menu retry and extended overlay wait timeouts to prevent premature failure stops caused by macOS window occlusion / App Nap throttling.
// v2.8.11: Robust End-of-Collection Termination & Row-by-Row Order
//   - Rewinds to top on start so earlier images are not missed if the user is scrolled down.
//   - Sorts visible tiles top-to-bottom so downloads strictly proceed in natural reading order without leaping past rows.
//   - Advances viewport row-by-row (~320px) only when all currently rendered tiles have been processed.
//   - Detects bottom boundary reliably and cleanly terminates after 4 checks with 0 new tiles, eliminating infinite hangs.
//   - Added live Stop button to cancel continuous collection download at any time.
//   - Uses instant nearest scrolling to prevent viewport bounce and DOM recycling during native clicks.
// v2.8.10: Context Menu Submenu Trigger Pre-Inspection
//   - Inspects mat-mdc-menu-item-submenu-trigger / aria-haspopup on "Download" item before clicking to distinguish 2K-capable items from direct download buttons.
//   - Cleanly closes the menu without firing the native un-renamed download and proceeds to 1K fallback.
// v2.8.9: Graceful Fallback for Models Without 2K Upscaling
//   - Handles non-2K models and workflows without triggering false failure halts.
//   - Automatically downloads the 1K original version if 1K downloading is enabled in the floating panel.
// v2.8.8: Scope Fix for Continuous Downloader Sidecars
//   - Lifted downloadText, downloadUrl, downloadBase64, and writeSidecar to module scope.
//   - Fixed ReferenceError: downloadText is not defined in runContinuousCollectionDownloader that caused 2K sidecars to fail and prematurely halt auto-scroll download.
// v2.8.7: Continuous Auto-Scroll & Download
//   - Replaced two-pass scan-and-rewind with continuous auto-scroll and download: downloads visible tiles immediately, then scrolls down to reveal the next batch.
//   - Shows real-time counter: "Downloaded: X images so far".
//   - Eliminates DOM recycling and virtual scroll lockups from rewinding long collections.
// v2.8.6: Inter-Resolution Throttle
//   - Added randomized throttle between 2K and 1K downloads on the same image (offset + rand(1..3)s) to match inter-image spacing.
// v2.8.5: Native UI Driving for 2K Upscaling & Standardized Naming
//   - Fixed PUBLIC_ERROR_UNUSUAL_ACTIVITY by driving Google Flow's native contextmenu -> "Download" -> "2K" flow.
//   - Native Angular UI calls pass reCAPTCHA Enterprise with human trust scores (isTrusted: true).
//   - Intercepted HTMLAnchorElement.prototype.click to rename native downloads to GoogleFlow_2K_<mediaId>.jpg.
//   - Synchronized JSON sidecars matching GoogleFlow_2K_<mediaId>.jpg.json.
//   - Added virtual scroll support to find and scroll tiles into view.
// v2.8.4: reCAPTCHA Analysis
//   - Removed hardcoded action: 'IMAGE_GENERATION' to match Google Flow's action: null config.
// v2.8.3: Credentials Mode
//   - Restored credentials: 'include' for batchexecute RPCs.
// v2.8.2: Intercepted XMLHttpRequest for live anti-XSRF ('at') and session tokens.
// v2.8.1: Injected projectId into SPrCad context array; displayed version on floating panel header.
// v2.8.0: Added collection scanner, 'n out of n_max' counter, auto-stop on failure, last-success info.
// v2.7.0: Supported official 1K original downloads via as29s RPC.
// (See CHANGELOG.md for full architectural details and findings)

// JSON sidecar instead of ⁠.txt + ⁠.md — a single ⁠image-filename.ext.json is written per image via the new ⁠buildJson(), producing exactly your target shape:
// Multi-line prompts — ⁠JSON.stringify automatically escapes newlines as ⁠\n. To make sure the newlines survive, the new ⁠extractText() helper converts ⁠<br> elements to ⁠\n and reads via ⁠textContent (so CSS line-clamp doesn't truncate long prompts), then trims and normalizes non-breaking spaces.
// getImageMetadata() now only returns ⁠prompt, ⁠model (used solely to derive the ⁠ai:model:* tag), and ⁠created
// ⁠writeSidecar() replaces ⁠writeSidecars() — one download, ⁠application/json MIME type. That means two files per image now (image + ⁠.json), so Chrome's multi-download prompt is lighter than before.
// Grouped sidecar — ⁠buildJson() now emits ⁠{ "tags": [...], "notes": [...] } instead of the flat array.
// ⁠buildNotes() — new helper that conditionally builds the numbered notes: ⁠1.Prompt: <prompt> first, then ⁠2.Created: <created>. Empty values are skipped, and the numbering stays sequential (so a prompt-only image gets just ⁠1.Prompt: ...).
// ⁠buildTags() — same conditional logic as before (static tags + one ⁠ai:model:* derived tag or the ⁠imagen_4 default + ⁠ai:upscaled only on a true 2K success), but I dropped the ⁠.sort() so the output preserves insertion order to match your example. Duplicates are still removed via ⁠Set.
// Sidecar example (for a 2K upscaled image with both prompt and created):
// {
//   "tags": [
//     "ai:generated",
//     "ai:service:google_flow",
//     "ai:model:nano_banana_2",
//     "ai:upscaled"
//   ],
//   "notes": [
//     "1.Prompt: Generate a 9x16 photo of a horse with a flowing mane,\ngalloping through a misty forest at dawn, cinematic lighting, ultra-realistic, 8k",
//     "2.Created: Jun 22, 2026"
//   ]
// }
// **Separate toggles for downloading 2K upscaled & default 1K** (both enabled by default) and a **minimize/expand** toggle for the panel.
// default model and offset options on the panel.

(function() {
    'use strict';

    const SCRIPT_VERSION = 'v2.8.20';

    console.log(`[Auto-Upscaler ${SCRIPT_VERSION}] Script loaded on:`, window.location.href);

    // Active upscale download tracker to capture and rename native Google Flow 2K downloads
    window.__active_upscale_download = null;

    const originalAnchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function() {
        try {
            if (window.__active_upscale_download && this.download && (this.download.includes('_2K_') || this.download.endsWith('.jpeg') || this.download.endsWith('.jpg') || this.download.endsWith('.png'))) {
                const current = window.__active_upscale_download;
                console.log(`[Auto-Upscaler] Intercepting native 2K download: "${this.download}" -> "${current.targetFilename}"`);
                this.download = current.targetFilename;
                if (typeof current.resolve === 'function') {
                    current.resolve(this.download);
                }
                window.__active_upscale_download = null;
            }
        } catch (e) {
            console.warn('[Auto-Upscaler] Error in anchor click hook:', e);
        }
        return originalAnchorClick.apply(this, arguments);
    };

    // Store tokens intercepted from normal page traffic or Google BOQ WIZ data
    window.__upscale_tokens = {
        authToken: '',       // Legacy Authorization header if present
        at: '',              // Google BOQ XSRF / session token (WIZ_global_data.SNlM0e or batchexecute POST body)
        bl: '',              // BOQ build label (WIZ_global_data.cfb2h or batchexecute URL query)
        fSid: '',            // BOQ session ID (WIZ_global_data.FdrFJe or batchexecute URL query)
        sourcePath: '',      // source-path parameter from batchexecute URL
        projectId: '',       // Extracted dynamically from URL or fetch
        sessionId: '',
        recaptchaToken: '',
        recaptchaSiteKey: '',
        recaptchaAction: ''  // Action name for grecaptcha (e.g. IMAGE_GENERATION)
    };
    window.__media_to_workflow = window.__media_to_workflow || {};
    window.__media_to_cdn_url = window.__media_to_cdn_url || {};

    function hookRecaptcha() {
        try {
            if (!window.grecaptcha) return;

            // 1. Hook grecaptcha.execute
            if (typeof window.grecaptcha.execute === 'function' && !window.grecaptcha.execute.__hooked) {
                const orig = window.grecaptcha.execute;
                window.grecaptcha.execute = async function(siteKey, actionObj) {
                    console.log('[Auto-Upscaler] Hook intercepted grecaptcha.execute call! siteKey:', siteKey, 'action:', actionObj);
                    if (siteKey && siteKey !== 'explicit') {
                        window.__upscale_tokens.recaptchaSiteKey = siteKey;
                    }
                    if (actionObj && actionObj.action) {
                        window.__upscale_tokens.recaptchaAction = actionObj.action;
                    }
                    const res = await orig.apply(this, arguments);
                    if (res && typeof res === 'string') {
                        console.log('[Auto-Upscaler] Hook intercepted generated token of length:', res.length);
                        window.__upscale_tokens.recaptchaToken = res;
                        updateStatusUI();
                    }
                    return res;
                };
                window.grecaptcha.execute.__hooked = true;
                console.log('[Auto-Upscaler] Successfully installed hook on grecaptcha.execute');
            }

            // 2. Hook grecaptcha.enterprise.execute
            if (window.grecaptcha.enterprise && typeof window.grecaptcha.enterprise.execute === 'function' && !window.grecaptcha.enterprise.__hooked) {
                const orig = window.grecaptcha.enterprise.execute;
                window.grecaptcha.enterprise.execute = async function(siteKey, actionObj) {
                    console.log('[Auto-Upscaler] Hook intercepted grecaptcha.enterprise.execute call! siteKey:', siteKey, 'action:', actionObj);
                    if (siteKey && siteKey !== 'explicit') {
                        window.__upscale_tokens.recaptchaSiteKey = siteKey;
                    }
                    if (actionObj && actionObj.action) {
                        window.__upscale_tokens.recaptchaAction = actionObj.action;
                    }
                    const res = await orig.apply(this, arguments);
                    if (res && typeof res === 'string') {
                        console.log('[Auto-Upscaler] Hook intercepted generated token of length:', res.length);
                        window.__upscale_tokens.recaptchaToken = res;
                        updateStatusUI();
                    }
                    return res;
                };
                window.grecaptcha.enterprise.__hooked = true;
                console.log('[Auto-Upscaler] Successfully installed hook on grecaptcha.enterprise.execute');
            }
        } catch (e) {}
    }

    // Attempt hook immediately on load, and keep checking until installed
    hookRecaptcha();
    const recaptchaHookPoll = setInterval(() => {
        hookRecaptcha();
        if (window.grecaptcha && window.grecaptcha.enterprise && window.grecaptcha.enterprise.__hooked) {
            clearInterval(recaptchaHookPoll);
        }
    }, 250);

    function getRecaptchaSiteKey() {
        if (window.__upscale_tokens.recaptchaSiteKey && window.__upscale_tokens.recaptchaSiteKey !== 'explicit') {
            return window.__upscale_tokens.recaptchaSiteKey;
        }

        // 1. Check DOM elements with data-sitekey
        const elWithKey = document.querySelector('[data-sitekey]');
        if (elWithKey) {
            const k = elWithKey.getAttribute('data-sitekey');
            if (k && k !== 'explicit') {
                window.__upscale_tokens.recaptchaSiteKey = k;
                return k;
            }
        }

        // 2. Check script tags for render=<sitekey>, ignoring 'explicit'
        const scripts = document.querySelectorAll('script[src*="recaptcha"]');
        for (const s of scripts) {
            const m = s.src.match(/render=([^&]+)/);
            if (m && m[1] && m[1] !== 'explicit') {
                window.__upscale_tokens.recaptchaSiteKey = m[1];
                return m[1];
            }
        }

        // 3. Inspect window.___grecaptcha_cfg
        try {
            if (window.___grecaptcha_cfg && window.___grecaptcha_cfg.clients) {
                const clients = window.___grecaptcha_cfg.clients;
                const findKey = (obj, depth = 0) => {
                    if (!obj || depth > 6) return null;
                    if (typeof obj === 'string') {
                        if (obj.length === 40 && /^[0-9a-zA-Z_-]{40}$/.test(obj) && obj !== 'explicit') {
                            return obj;
                        }
                        return null;
                    }
                    if (typeof obj === 'object') {
                        for (const k of Object.keys(obj)) {
                            try {
                                if (obj[k] instanceof Node) continue;
                                const res = findKey(obj[k], depth + 1);
                                if (res) return res;
                            } catch (e) {}
                        }
                    }
                    return null;
                };
                const found = findKey(clients);
                if (found) {
                    console.log('[Auto-Upscaler] Found sitekey in ___grecaptcha_cfg:', found);
                    window.__upscale_tokens.recaptchaSiteKey = found;
                    return found;
                }
            }
        } catch (e) {}

        // 4. Search inline scripts for 40-character sitekey pattern (e.g. 6L...)
        try {
            for (const s of document.querySelectorAll('script:not([src])')) {
                const text = s.textContent || '';
                const m = text.match(/['"](6L[0-9a-zA-Z_-]{38})['"]/);
                if (m) {
                    console.log('[Auto-Upscaler] Found sitekey in inline script:', m[1]);
                    window.__upscale_tokens.recaptchaSiteKey = m[1];
                    return m[1];
                }
            }
        } catch (e) {}

        return '';
    }

    function extractTokensFromWiz() {
        hookRecaptcha();
        if (typeof window.WIZ_global_data === 'object' && window.WIZ_global_data !== null) {
            const w = window.WIZ_global_data;
            if (w.SNlM0e && !window.__upscale_tokens.at) {
                window.__upscale_tokens.at = w.SNlM0e;
            }
            if (w.cfb2h && !window.__upscale_tokens.bl) {
                window.__upscale_tokens.bl = w.cfb2h;
            }
            if (w.FdrFJe && !window.__upscale_tokens.fSid) {
                window.__upscale_tokens.fSid = w.FdrFJe;
            }
        }
        getRecaptchaSiteKey();
    }

    function findWorkflowMappings(obj, parentWfId = '') {
        if (!obj || typeof obj !== 'object') return;
        let currentWfId = parentWfId;
        if (typeof obj.name === 'string' && /([0-9a-f-]{36})/.test(obj.name)) {
            const m = obj.name.match(/([0-9a-f-]{36})/);
            if (m) currentWfId = m[1];
        } else if (typeof obj.workflowId === 'string') {
            currentWfId = obj.workflowId;
        }

        if (typeof obj.mediaId === 'string' && currentWfId) {
            window.__media_to_workflow[obj.mediaId] = currentWfId;
        }

        for (const k of Object.keys(obj)) {
            if (typeof obj[k] === 'object' && obj[k] !== null) {
                findWorkflowMappings(obj[k], currentWfId);
            }
        }
    }

    // ---- CONFIGURE YOUR STATIC TAGS HERE ----
    const STATIC_TAGS = ['ai:generated', 'ai:service:google_flow'];
    const DEFAULT_MODEL_NAME = 'imagen_4'; // default value pre-filled in the panel textbox

    // ---- WAIT / THROTTLE DEFAULTS (seconds) — editable in the panel ----
    const SUCCESS_WAIT_OFFSET = 3;      // constant base wait after a success
    const SUCCESS_WAIT_RAND_MIN = 1;    // random extra wait, lower bound
    const SUCCESS_WAIT_RAND_MAX = 3;    // random extra wait, upper bound
    const FAILURE_WAIT_OFFSET = 7;      // constant base wait after a failure
    const FAILURE_WAIT_RAND_MIN = 1;    // random extra wait, lower bound
    const FAILURE_WAIT_RAND_MAX = 3;    // random extra wait, upper bound

    function getProjectId() {
        // Try to grab from the current URL first: /fx/tools/flow/project/<id> or /project/<id>
        const match = window.location.pathname.match(/\/project\/([0-9a-f-]+)/);
        return match ? match[1] : window.__upscale_tokens.projectId;
    }

    // 0. Global UI Container (pure DOM construction for full CSP & Trusted-Types compatibility)
    const controlPanel = document.createElement('div');
    controlPanel.id = 'flow-auto-upscaler-panel';
    Object.assign(controlPanel.style, {
        position: 'fixed',
        bottom: '20px',
        right: '20px',
        backgroundColor: 'rgba(0, 0, 0, 0.95)',
        color: '#fff',
        padding: '14px',
        borderRadius: '8px',
        zIndex: '2147483647',
        fontFamily: 'monospace',
        fontSize: '12px',
        width: '260px',
        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.6)',
        border: '1px solid #444',
        boxSizing: 'border-box',
        display: 'block',
        visibility: 'visible',
    });

    const panelHeader = document.createElement('div');
    panelHeader.id = 'panel-header';
    Object.assign(panelHeader.style, {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '10px',
    });

    const panelTitle = document.createElement('strong');
    panelTitle.textContent = `Auto-Upscaler ${SCRIPT_VERSION}`;
    panelHeader.appendChild(panelTitle);

    const btnMinimize = document.createElement('button');
    btnMinimize.id = 'btn-minimize';
    btnMinimize.title = 'Minimize';
    btnMinimize.textContent = '–';
    Object.assign(btnMinimize.style, {
        cursor: 'pointer',
        background: '#444',
        color: '#fff',
        border: 'none',
        borderRadius: '4px',
        width: '22px',
        height: '22px',
        lineHeight: '1',
        fontSize: '14px',
    });
    panelHeader.appendChild(btnMinimize);
    controlPanel.appendChild(panelHeader);

    const panelContent = document.createElement('div');
    panelContent.id = 'panel-content';
    panelContent.style.marginTop = '10px';

    const statusRow = document.createElement('div');
    statusRow.style.marginBottom = '10px';
    const statusTitle = document.createElement('strong');
    statusTitle.textContent = 'Status';
    statusRow.appendChild(statusTitle);
    statusRow.appendChild(document.createElement('br'));
    statusRow.appendChild(document.createTextNode('Auth: '));

    const statusAuth = document.createElement('span');
    statusAuth.id = 'status-auth';
    statusAuth.style.color = '#F44336';
    statusAuth.textContent = '❌';
    statusRow.appendChild(statusAuth);

    statusRow.appendChild(document.createTextNode(' | Recaptcha: '));

    const statusRecaptcha = document.createElement('span');
    statusRecaptcha.id = 'status-recaptcha';
    statusRecaptcha.style.color = '#F44336';
    statusRecaptcha.textContent = '❌';
    statusRow.appendChild(statusRecaptcha);
    panelContent.appendChild(statusRow);

    const selectedRow = document.createElement('div');
    selectedRow.style.marginBottom = '10px';
    selectedRow.appendChild(document.createTextNode('Selected: '));
    const statusSelected = document.createElement('span');
    statusSelected.id = 'status-selected';
    statusSelected.style.color = '#2196F3';
    statusSelected.textContent = '0';
    selectedRow.appendChild(statusSelected);
    panelContent.appendChild(selectedRow);

    // Download checkboxes
    const dlDiv = document.createElement('div');
    Object.assign(dlDiv.style, {
        marginBottom: '10px',
        paddingBottom: '10px',
        borderBottom: '1px solid #444',
    });

    const lbl2k = document.createElement('label');
    Object.assign(lbl2k.style, {
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: '5px',
        fontSize: '11px',
        marginBottom: '6px',
    });
    const cbDownload2k = document.createElement('input');
    cbDownload2k.type = 'checkbox';
    cbDownload2k.id = 'cb-download-2k';
    cbDownload2k.checked = true;
    cbDownload2k.style.cursor = 'pointer';
    cbDownload2k.style.margin = '0';
    lbl2k.appendChild(cbDownload2k);
    lbl2k.appendChild(document.createTextNode('Download 2K upscaled'));
    dlDiv.appendChild(lbl2k);

    const lbl1k = document.createElement('label');
    Object.assign(lbl1k.style, {
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: '5px',
        fontSize: '11px',
    });
    const cbDownload1k = document.createElement('input');
    cbDownload1k.type = 'checkbox';
    cbDownload1k.id = 'cb-download-1k';
    cbDownload1k.checked = true;
    cbDownload1k.style.cursor = 'pointer';
    cbDownload1k.style.margin = '0';
    lbl1k.appendChild(cbDownload1k);
    lbl1k.appendChild(document.createTextNode('Download default 1K'));
    dlDiv.appendChild(lbl1k);

    const lblSources = document.createElement('label');
    Object.assign(lblSources.style, {
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: '5px',
        fontSize: '11px',
    });
    const cbDownloadSources = document.createElement('input');
    cbDownloadSources.type = 'checkbox';
    cbDownloadSources.id = 'cb-download-sources';
    cbDownloadSources.checked = localStorage.getItem('flow_download_sources') === 'true';
    cbDownloadSources.style.cursor = 'pointer';
    cbDownloadSources.style.margin = '0';
    lblSources.appendChild(cbDownloadSources);
    lblSources.appendChild(document.createTextNode('Download unique sources'));
    dlDiv.appendChild(lblSources);

    const lblMetaOnly = document.createElement('label');
    Object.assign(lblMetaOnly.style, {
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: '5px',
        fontSize: '11px',
        marginTop: '6px',
        color: '#ffb74d',
    });
    const cbMetaOnly = document.createElement('input');
    cbMetaOnly.type = 'checkbox';
    cbMetaOnly.id = 'cb-metadata-only';
    cbMetaOnly.checked = localStorage.getItem('flow_metadata_only') === 'true';
    cbMetaOnly.style.cursor = 'pointer';
    cbMetaOnly.style.margin = '0';
    lblMetaOnly.appendChild(cbMetaOnly);
    lblMetaOnly.appendChild(document.createTextNode('Metadata only (save JSON sidecars only)'));
    dlDiv.appendChild(lblMetaOnly);

    panelContent.appendChild(dlDiv);

    // Toast notifications blocking
    const toastDiv = document.createElement('div');
    Object.assign(toastDiv.style, {
        marginBottom: '10px',
        paddingBottom: '10px',
        borderBottom: '1px solid #444',
    });

    const lblBlockTrash = document.createElement('label');
    Object.assign(lblBlockTrash.style, {
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: '5px',
        fontSize: '11px',
    });
    const cbBlockTrash = document.createElement('input');
    cbBlockTrash.type = 'checkbox';
    cbBlockTrash.id = 'cb-block-trash-toast';
    cbBlockTrash.checked = localStorage.getItem('flow_block_trash_toast') !== 'false';
    cbBlockTrash.style.cursor = 'pointer';
    cbBlockTrash.style.margin = '0';
    lblBlockTrash.appendChild(cbBlockTrash);
    lblBlockTrash.appendChild(document.createTextNode('Block "Moved to trash" toast'));
    toastDiv.appendChild(lblBlockTrash);
    panelContent.appendChild(toastDiv);

    // Default model
    const modelDiv = document.createElement('div');
    Object.assign(modelDiv.style, {
        marginBottom: '10px',
        paddingBottom: '10px',
        borderBottom: '1px solid #444',
    });

    const lblModel = document.createElement('label');
    Object.assign(lblModel.style, {
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: '5px',
        fontSize: '11px',
        marginBottom: '6px',
    });
    const defaultModelCb = document.createElement('input');
    defaultModelCb.type = 'checkbox';
    defaultModelCb.id = 'cb-default-model';
    defaultModelCb.checked = true;
    defaultModelCb.style.cursor = 'pointer';
    defaultModelCb.style.margin = '0';
    lblModel.appendChild(defaultModelCb);
    lblModel.appendChild(document.createTextNode('Use default model when missing'));
    modelDiv.appendChild(lblModel);

    const modelInpRow = document.createElement('div');
    Object.assign(modelInpRow.style, {
        display: 'flex',
        alignItems: 'center',
        gap: '5px',
        fontSize: '11px',
    });
    const lblModelPrefix = document.createElement('span');
    lblModelPrefix.textContent = 'ai:model:';
    modelInpRow.appendChild(lblModelPrefix);

    const defaultModelInp = document.createElement('input');
    defaultModelInp.type = 'text';
    defaultModelInp.id = 'inp-default-model';
    defaultModelInp.value = DEFAULT_MODEL_NAME;
    Object.assign(defaultModelInp.style, {
        flex: '1',
        minWidth: '0',
        background: '#222',
        color: '#fff',
        border: '1px solid #555',
        borderRadius: '3px',
        padding: '2px 4px',
        fontFamily: 'monospace',
        fontSize: '11px',
    });
    modelInpRow.appendChild(defaultModelInp);
    modelDiv.appendChild(modelInpRow);
    panelContent.appendChild(modelDiv);

    // Offset settings
    const offsetDiv = document.createElement('div');
    Object.assign(offsetDiv.style, {
        marginBottom: '10px',
        paddingBottom: '10px',
        borderBottom: '1px solid #444',
    });

    function createOffsetRow(label, id, defaultVal, isLast) {
        const row = document.createElement('div');
        Object.assign(row.style, {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '5px',
            fontSize: '11px',
            marginBottom: isLast ? '0' : '6px',
        });
        const span = document.createElement('span');
        span.textContent = label;
        row.appendChild(span);

        const inp = document.createElement('input');
        inp.type = 'number';
        inp.id = id;
        inp.value = String(defaultVal);
        inp.min = '0';
        inp.step = '1';
        Object.assign(inp.style, {
            width: '55px',
            background: '#222',
            color: '#fff',
            border: '1px solid #555',
            borderRadius: '3px',
            padding: '2px 4px',
            fontFamily: 'monospace',
            fontSize: '11px',
        });
        row.appendChild(inp);
        return inp;
    }

    const inpSuccessOffset = createOffsetRow('Success offset (s)', 'inp-success-offset', SUCCESS_WAIT_OFFSET, false);
    offsetDiv.appendChild(inpSuccessOffset.parentElement);
    const inpFailureOffset = createOffsetRow('Failure offset (s)', 'inp-failure-offset', FAILURE_WAIT_OFFSET, false);
    offsetDiv.appendChild(inpFailureOffset.parentElement);
    panelContent.appendChild(offsetDiv);

    // Action button
    const btnUpscale = document.createElement('button');
    btnUpscale.id = 'btn-upscale-selected';
    btnUpscale.textContent = 'Upscale / Download Selected';
    Object.assign(btnUpscale.style, {
        width: '100%',
        padding: '8px',
        cursor: 'pointer',
        backgroundColor: '#2196F3',
        color: 'white',
        border: 'none',
        borderRadius: '4px',
    });
    panelContent.appendChild(btnUpscale);

    // Collection Download button
    const btnDownloadCollection = document.createElement('button');
    btnDownloadCollection.id = 'btn-download-collection';
    btnDownloadCollection.textContent = 'Auto Scroll & Download Collection';
    Object.assign(btnDownloadCollection.style, {
        width: '100%',
        padding: '8px',
        marginTop: '6px',
        cursor: 'pointer',
        backgroundColor: '#4CAF50',
        color: 'white',
        border: 'none',
        borderRadius: '4px',
    });
    panelContent.appendChild(btnDownloadCollection);

    // Status / Last Downloaded info card
    const statusCard = document.createElement('div');
    statusCard.id = 'upscaler-status-card';
    Object.assign(statusCard.style, {
        marginTop: '8px',
        padding: '6px 8px',
        backgroundColor: '#1a1a1a',
        border: '1px solid #333',
        borderRadius: '4px',
        fontSize: '11px',
        color: '#aaa',
        lineHeight: '1.4',
        wordBreak: 'break-word',
        whiteSpace: 'pre-wrap',
    });
    statusCard.textContent = 'Ready';
    panelContent.appendChild(statusCard);

    controlPanel.appendChild(panelContent);

    // ---- Minimize / restore panel ----
    let panelMinimized = false;
    btnMinimize.onclick = () => {
        panelMinimized = !panelMinimized;
        panelContent.style.display = panelMinimized ? 'none' : 'block';
        btnMinimize.textContent = panelMinimized ? '+' : '–';
        btnMinimize.title = panelMinimized ? 'Expand' : 'Minimize';
    };

    // ---- Enable/disable the default-model textbox with its checkbox ----
    defaultModelCb.addEventListener('change', () => {
        defaultModelInp.disabled = !defaultModelCb.checked;
        modelInpRow.style.opacity = defaultModelCb.checked ? '1' : '0.4';
    });

    // ---- Update action button labels and toggles when options change ----
    const updateModeUI = () => {
        const do2k = cbDownload2k.checked;
        const do1k = cbDownload1k.checked;
        const doSrc = cbDownloadSources.checked;
        const canDoMeta = do2k || do1k;

        // If neither 1K nor 2K is enabled, disable the JSON metadata checkbox
        cbMetaOnly.disabled = !canDoMeta;
        lblMetaOnly.style.opacity = canDoMeta ? '1' : '0.4';
        lblMetaOnly.style.cursor = canDoMeta ? 'pointer' : 'not-allowed';
        cbMetaOnly.style.cursor = canDoMeta ? 'pointer' : 'not-allowed';
        lblMetaOnly.title = canDoMeta
            ? ''
            : 'Enable at least one resolution (1K or 2K) to save metadata sidecars';

        const isMeta = canDoMeta && cbMetaOnly.checked;

        if (!window.__is_auto_downloader_running) {
            if (!do2k && !do1k && doSrc) {
                btnUpscale.textContent = 'Download Sources Only (Selected)';
                btnDownloadCollection.textContent = 'Auto Scroll & Download Sources Only';
            } else if (isMeta && doSrc) {
                btnUpscale.textContent = 'Save Metadata & Sources (Selected)';
                btnDownloadCollection.textContent = 'Auto Scroll & Save Meta/Sources';
            } else if (isMeta) {
                btnUpscale.textContent = 'Save Metadata (Selected)';
                btnDownloadCollection.textContent = 'Auto Scroll & Save Metadata';
            } else {
                btnUpscale.textContent = 'Upscale / Download Selected';
                btnDownloadCollection.textContent = 'Auto Scroll & Download Collection';
            }
        }
    };
    cbMetaOnly.addEventListener('change', () => {
        localStorage.setItem('flow_metadata_only', cbMetaOnly.checked ? 'true' : 'false');
        updateModeUI();
    });
    cbDownloadSources.addEventListener('change', () => {
        localStorage.setItem('flow_download_sources', cbDownloadSources.checked ? 'true' : 'false');
        updateModeUI();
    });
    cbDownload1k.addEventListener('change', () => {
        updateModeUI();
    });
    cbDownload2k.addEventListener('change', () => {
        updateModeUI();
    });
    updateModeUI();

    // ---- TRASH TOAST NOTIFICATION BLOCKER ----
    cbBlockTrash.addEventListener('change', () => {
        localStorage.setItem('flow_block_trash_toast', cbBlockTrash.checked ? 'true' : 'false');
        if (cbBlockTrash.checked) {
            dismissTrashSnackbars();
        }
    });

    function isBlockTrashToastEnabled() {
        return cbBlockTrash.checked;
    }

    function processTrashSnackbar(node) {
        if (!isBlockTrashToastEnabled() || !node || node.nodeType !== 1) return;

        // Fast check if node or any descendant has snackbar label containing "moved to trash"
        const isLabel = node.matches?.('[matsnackbarlabel], .mat-mdc-snack-bar-label, .mdc-snackbar__label');
        const label = isLabel ? node : node.querySelector?.('[matsnackbarlabel], .mat-mdc-snack-bar-label, .mdc-snackbar__label');

        if (label && /moved to trash/i.test(label.textContent || '')) {
            const pane = label.closest('.cdk-overlay-pane') ||
                         label.closest('mat-snack-bar-container') ||
                         label.closest('.mdc-snackbar') ||
                         node.closest('.cdk-overlay-pane');

            if (pane) {
                pane.classList.add('flow-blocked-snackbar');
                pane.style.setProperty('display', 'none', 'important');
                pane.style.setProperty('visibility', 'hidden', 'important');
                pane.style.setProperty('pointer-events', 'none', 'important');
                pane.style.setProperty('opacity', '0', 'important');
            }
            // IMPORTANT: Do NOT click button[matsnackbaraction] here — on the "Moved to trash"
            // snackbar, that action button is "Undo", which restores the trashed image back to
            // the root of the Flow project! Hiding the pane via CSS is sufficient.
        }
    }

    function dismissTrashSnackbars() {
        if (!isBlockTrashToastEnabled()) return;
        const labels = document.querySelectorAll('[matsnackbarlabel], .mat-mdc-snack-bar-label, .mdc-snackbar__label');
        for (const l of labels) {
            processTrashSnackbar(l);
        }
    }

    // Inject CSS to instantly suppress any flagged snackbar overlay pane without flicker
    const toastBlockerStyle = document.createElement('style');
    toastBlockerStyle.id = 'flow-toast-blocker-style';
    toastBlockerStyle.textContent = `
        .flow-blocked-snackbar,
        .cdk-overlay-pane:has(.flow-blocked-snackbar),
        .cdk-global-overlay-wrapper:has(.flow-blocked-snackbar) {
            display: none !important;
            opacity: 0 !important;
            visibility: hidden !important;
            pointer-events: none !important;
        }
    `;
    (document.head || document.documentElement).appendChild(toastBlockerStyle);

    // ---- FLOATING VIEWPORT-LOCKED DELETE BUTTON ON SINGLE-IMAGE (/edit/) PAGES ----
    const FLOATING_DEL_SIZE = 44;
    const floatingDeleteBtn = document.createElement('button');
    floatingDeleteBtn.id = 'flow-floating-delete-btn';
    floatingDeleteBtn.type = 'button';
    floatingDeleteBtn.title = 'Delete image';
    floatingDeleteBtn.setAttribute('aria-label', 'Delete image');
    Object.assign(floatingDeleteBtn.style, {
        position: 'fixed',
        right: '10px',
        top: '50%',
        transform: 'translateY(-50%)',
        width: `${FLOATING_DEL_SIZE}px`,
        height: `${FLOATING_DEL_SIZE}px`,
        borderRadius: '50%',
        backgroundColor: 'rgba(28, 28, 32, 0.92)',
        color: '#fff',
        border: '1px solid rgba(255, 255, 255, 0.25)',
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.65)',
        cursor: 'pointer',
        zIndex: '2147483647',
        display: 'none',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0',
        margin: '0',
        outline: 'none',
        transition: 'background-color 0.15s ease, border-color 0.15s ease',
    });

    const floatingDeleteIcon = document.createElement('mat-icon');
    floatingDeleteIcon.className = 'mat-icon notranslate google-symbols mat-icon-no-color';
    floatingDeleteIcon.setAttribute('role', 'img');
    floatingDeleteIcon.setAttribute('aria-hidden', 'true');
    floatingDeleteIcon.setAttribute('data-mat-icon-type', 'font');
    floatingDeleteIcon.textContent = 'delete';
    Object.assign(floatingDeleteIcon.style, {
        fontSize: '22px',
        width: '22px',
        height: '22px',
        lineHeight: '22px',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
    });
    floatingDeleteBtn.appendChild(floatingDeleteIcon);

    floatingDeleteBtn.addEventListener('mouseenter', () => {
        floatingDeleteBtn.style.backgroundColor = '#d32f2f';
        floatingDeleteBtn.style.borderColor = '#ff6659';
    });
    floatingDeleteBtn.addEventListener('mouseleave', () => {
        floatingDeleteBtn.style.backgroundColor = 'rgba(28, 28, 32, 0.92)';
        floatingDeleteBtn.style.borderColor = 'rgba(255, 255, 255, 0.25)';
    });

    function findNativeEditDeleteButton() {
        if (!window.location.pathname.includes('/edit/')) return null;
        const icons = document.querySelectorAll('mat-icon, .google-symbols');
        for (const icon of icons) {
            if (icon.closest('#flow-floating-delete-btn')) continue;
            if ((icon.textContent || '').trim() === 'delete') {
                const btn = icon.closest('button, [role="button"], a');
                if (btn) return btn;
            }
        }
        return null;
    }

    floatingDeleteBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const nativeBtn = findNativeEditDeleteButton();
        if (nativeBtn) {
            nativeBtn.click();
        }
    });

    function updateFloatingDeletePosition() {
        if (floatingDeleteBtn.style.display === 'none') return;
        const vv = window.visualViewport;
        if (vv && vv.scale > 1.01) {
            const invScale = 1 / vv.scale;
            const scaledSize = FLOATING_DEL_SIZE * invScale;
            const margin = 10 * invScale;
            const left = vv.offsetLeft + vv.width - scaledSize - margin;
            const top = vv.offsetTop + (vv.height / 2) - (scaledSize / 2);
            floatingDeleteBtn.style.right = 'auto';
            floatingDeleteBtn.style.left = `${left}px`;
            floatingDeleteBtn.style.top = `${top}px`;
            floatingDeleteBtn.style.transformOrigin = '0 0';
            floatingDeleteBtn.style.transform = `scale(${invScale})`;
        } else {
            floatingDeleteBtn.style.left = 'auto';
            floatingDeleteBtn.style.right = '10px';
            floatingDeleteBtn.style.top = '50%';
            floatingDeleteBtn.style.transformOrigin = 'center center';
            floatingDeleteBtn.style.transform = 'translateY(-50%)';
        }
    }

    function syncFloatingDeleteButton() {
        if (window.top !== window.self) return;
        const root = document.body || document.documentElement;
        if (root && !document.getElementById('flow-floating-delete-btn')) {
            root.appendChild(floatingDeleteBtn);
        }

        const nativeBtn = findNativeEditDeleteButton();
        if (nativeBtn) {
            // Hide the original inline delete button so it visually moves to the right window border
            if (!nativeBtn.dataset.flowDeleteHidden) {
                nativeBtn.dataset.flowDeleteHidden = 'true';
                nativeBtn.style.setProperty('opacity', '0', 'important');
                nativeBtn.style.setProperty('pointer-events', 'none', 'important');
                nativeBtn.style.setProperty('width', '0px', 'important');
                nativeBtn.style.setProperty('min-width', '0px', 'important');
                nativeBtn.style.setProperty('padding', '0px', 'important');
                nativeBtn.style.setProperty('margin', '0px', 'important');
                nativeBtn.style.setProperty('overflow', 'hidden', 'important');
                nativeBtn.style.setProperty('border', 'none', 'important');
            }
            if (floatingDeleteBtn.style.display !== 'flex') {
                floatingDeleteBtn.style.display = 'flex';
            }
            updateFloatingDeletePosition();
        } else {
            if (floatingDeleteBtn.style.display !== 'none') {
                floatingDeleteBtn.style.display = 'none';
            }
        }
    }

    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', updateFloatingDeletePosition, { passive: true });
        window.visualViewport.addEventListener('scroll', updateFloatingDeletePosition, { passive: true });
    }
    window.addEventListener('resize', updateFloatingDeletePosition, { passive: true });
    window.addEventListener('scroll', updateFloatingDeletePosition, { passive: true });

    // MutationObserver to catch snackbars as soon as Angular CDK appends them to DOM
    // and keep the floating delete button synced on /edit/ navigation
    const toastObserver = new MutationObserver((mutations) => {
        if (window.location.pathname.includes('/edit/')) {
            syncFloatingDeleteButton();
        } else if (floatingDeleteBtn.style.display !== 'none') {
            floatingDeleteBtn.style.display = 'none';
        }
        if (!isBlockTrashToastEnabled()) return;
        for (const m of mutations) {
            for (const n of m.addedNodes) {
                processTrashSnackbar(n);
            }
        }
    });
    toastObserver.observe(document.documentElement, { childList: true, subtree: true });

    // Mount floating panel safely across SPA navigation / React hydration
    function mountControlPanel() {
        if (window.top !== window.self) return;
        syncFloatingDeleteButton();
        if (document.getElementById('flow-auto-upscaler-panel')) return;
        const root = document.body || document.documentElement;
        if (root) {
            root.appendChild(controlPanel);
            console.log('[Auto-Upscaler] Floating control panel mounted to', root.tagName);
            updateStatusUI();
            updateSelectedCount();
        }
    }

    mountControlPanel();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mountControlPanel);
    }
    window.addEventListener('load', mountControlPanel);

    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    // Returns milliseconds: (offset + random(min..max)) seconds
    const computeWaitMs = (offsetSec, minSec, maxSec) => {
        const rand = Math.random() * (maxSec - minSec) + minSec;
        return Math.round((offsetSec + rand) * 1000);
    };

    // Read the editable offsets from the panel (fall back to the constants)
    function getSuccessOffset() {
        const v = parseFloat(inpSuccessOffset.value);
        return isNaN(v) || v < 0 ? SUCCESS_WAIT_OFFSET : v;
    }
    function getFailureOffset() {
        const v = parseFloat(inpFailureOffset.value);
        return isNaN(v) || v < 0 ? FAILURE_WAIT_OFFSET : v;
    }

    // Update the "Selected: N" counter in the floating panel
    function updateSelectedCount() {
        const count = document.querySelectorAll('.upscaler-checkbox:checked').length;
        statusSelected.textContent = String(count);
    }

    async function getFreshRecaptchaToken() {
        try {
            hookRecaptcha();
            const siteKey = getRecaptchaSiteKey();
            const action = window.__upscale_tokens.recaptchaAction || null;
            console.log(`[Auto-Upscaler] Requesting reCAPTCHA token with siteKey: "${siteKey}", action:`, action);

            const execFn = (window.grecaptcha && window.grecaptcha.enterprise && typeof window.grecaptcha.enterprise.execute === 'function')
                ? window.grecaptcha.enterprise.execute
                : (window.grecaptcha && typeof window.grecaptcha.execute === 'function')
                    ? window.grecaptcha.execute
                    : null;

            if (execFn && siteKey && siteKey !== 'explicit') {
                // Do not force IMAGE_GENERATION action since Google Flow registers reCAPTCHA with action: null
                const freshToken = action ? await execFn(siteKey, {action: action}) : await execFn(siteKey);
                if (freshToken) {
                    console.log(`[Auto-Upscaler] Generated fresh reCAPTCHA token! (length: ${freshToken.length})`);
                    window.__upscale_tokens.recaptchaToken = freshToken;
                    updateStatusUI();
                    return freshToken;
                }
            } else {
                console.warn(`[Auto-Upscaler] Cannot call grecaptcha execute: grecaptcha=${!!window.grecaptcha}, enterprise=${!!window.grecaptcha?.enterprise}, siteKey="${siteKey}"`);
            }
        } catch (e) {
            console.warn("[Auto-Upscaler] Error calling grecaptcha execute:", e);
        }

        if (window.__upscale_tokens.recaptchaToken) {
            console.log("[Auto-Upscaler] Using cached/intercepted reCAPTCHA token (length: " + window.__upscale_tokens.recaptchaToken.length + ")");
            return window.__upscale_tokens.recaptchaToken;
        }

        console.error("[Auto-Upscaler] No valid reCAPTCHA token available!");
        return '';
    }

    // Extract text while preserving line breaks (<br> -> \n).
    // Uses textContent (not innerText) so CSS line-clamp doesn't truncate the prompt.
    function extractText(el) {
        if (!el) return '';
        const clone = el.cloneNode(true);
        clone.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
        return clone.textContent.replace(/\u00a0/g, ' ').trim();
    }

    // ---- METADATA EXTRACTION ----
    function getBatchContainer(el) {
        if (!el) return null;
        return el.closest('.batch-container') ||
               el.closest('flow-generation-row') ||
               el.closest('.virtual-item-container') ||
               el.closest('[data-item-index]') ||
               el.closest('div[data-index]') ||
               el.closest('flow-grid-tile-container');
    }

    function extractMetadataFromBatch(row) {
        const meta = { prompt: '', model: '', created: '', sources: [], sourceItems: [] };
        if (!row) return meta;

        // 1. Prompt extraction
        const promptEl = row.querySelector('flow-expandable-prompt .text-part') ||
                         row.querySelector('flow-expandable-prompt .prompt-text') ||
                         row.querySelector('[data-allow-text-selection="true"]');
        if (promptEl) {
            meta.prompt = extractText(promptEl);
        }

        // 2. Created & Model extraction (new DOM: .metadata .metadata-row)
        const metaRows = Array.from(row.querySelectorAll('.metadata .metadata-row, .metadata-row'));
        if (metaRows.length > 0) {
            for (const r of metaRows) {
                const text = r.textContent.trim();
                if (/^Created/i.test(text)) {
                    meta.created = text.replace(/^Created\s*/i, '').trim();
                } else {
                    const spans = Array.from(r.querySelectorAll('span'));
                    for (const s of spans) {
                        const spanText = s.textContent.trim();
                        if (spanText && !/^\d+:\d+$/.test(spanText) && !s.querySelector('mat-icon, i')) {
                            meta.model = spanText.replace(/^[^\p{L}\p{N}]+/u, '').trim();
                            break;
                        }
                    }
                }
            }
        }

        // Old DOM fallback (footer block)
        if (!meta.created || !meta.model) {
            const footer = Array.from(row.querySelectorAll('div')).find(d =>
                d.children.length >= 2 &&
                d.firstElementChild &&
                /^Created/.test(d.firstElementChild.textContent)
            );
            if (footer) {
                const childDivs = Array.from(footer.children);
                if (!meta.created && childDivs[0]) {
                    meta.created = childDivs[0].textContent.trim().replace(/^Created\s*/, '');
                }
                if (!meta.model) {
                    const modelDiv = childDivs.slice(1).find(d => !d.querySelector('i, mat-icon'));
                    if (modelDiv) {
                        meta.model = modelDiv.textContent.replace(/^[^\p{L}\p{N}]+/u, '').trim();
                    }
                }
            }
        }

        // 3. Source / Ingredient Images extraction
        const sourceIds = [];
        const sourceItems = [];
        const batchRoot = row.closest('.batch-container, flow-generation-row, .virtual-item-container, [data-item-index]') || row;
        const ingredientImgs = Array.from(batchRoot.querySelectorAll('.ingredients-list img, flow-ingredient-chip img, flow-image-ingredient-chip img, [class*="ingredient"] img'));
        for (const ingImg of ingredientImgs) {
            const src = ingImg.src || ingImg.getAttribute('src') || '';
            const match = src.match(/\/image\/([0-9a-fA-F-]{36})/i) ||
                          src.match(/\/image\/([0-9a-fA-F-]+)/i) ||
                          src.match(/name=([0-9a-fA-F-]+)/i) ||
                          src.match(/([0-9a-fA-F-]{36})/i);
            if (match && match[1]) {
                const sid = match[1];
                if (!sourceIds.includes(sid)) {
                    sourceIds.push(sid);
                    sourceItems.push({ id: sid, url: src });
                }
            }
        }
        meta.sources = sourceIds;
        meta.sourceItems = sourceItems;

        return meta;
    }

    function getImageMetadata(mediaId) {
        const el = document.querySelector(`img[data-media-id="${mediaId}"]`) ||
                   document.querySelector(`img[alt="Generated image"][src*="name=${mediaId}"]`) ||
                   document.querySelector(`img[src*="name=${mediaId}"]`) ||
                   document.querySelector(`img[src*="${mediaId}"]`) ||
                   document.querySelector(`.upscaler-checkbox[value="${mediaId}"]`);
        if (!el) return { prompt: '', model: '', created: '', sources: [], sourceItems: [] };

        const row = getBatchContainer(el);
        return extractMetadataFromBatch(row);
    }

    // Slugify a model name into "ai:model:<slug>", or return null if empty
    function slugModelTag(name) {
        if (!name) return null;
        const slug = name.toLowerCase().replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '');
        return slug ? `ai:model:${slug}` : null;
    }

    // Decide the model tag: extracted model wins; else the panel default (if enabled); else omit
    function modelToTag(model) {
        const extracted = slugModelTag(model);
        if (extracted) return extracted;

        if (defaultModelCb.checked) {
            return slugModelTag(defaultModelInp.value.trim());
        }
        return null; // omit model tag entirely when missing and default is off
    }

    // Build the tags array (deduped, insertion order preserved)
    function buildTags(meta, upscaled) {
        const tags = [...STATIC_TAGS];
        const modelTag = modelToTag(meta.model);
        if (modelTag) tags.push(modelTag);
        if (upscaled) tags.push('ai:upscaled');
        return [...new Set(tags)];
    }

    // Build the notes array (conditional, numbered: Prompt first, Created second, Source third)
    function buildNotes(meta) {
        const notes = [];
        let n = 1;
        if (meta.prompt)  notes.push(`${n++}.Prompt: ${meta.prompt}`);
        if (meta.created) notes.push(`${n++}.Created: ${meta.created}`);
        if (meta.sources && meta.sources.length > 0) {
            notes.push(`${n++}.Source: ${meta.sources.join(', ')}`);
        }
        return notes;
    }

    // Build the grouped .json sidecar
    function buildJson(meta, upscaled) {
        const obj = {
            tags: buildTags(meta, upscaled),
            notes: buildNotes(meta)
        };
        if (meta.sources && meta.sources.length > 0) {
            obj.sources = meta.sources;
        }
        return JSON.stringify(obj, null, 2);
    }

    let reqCounter = 6060000;
    async function sendBatchExecuteUpscale(mediaId, freshRecaptchaToken) {
        const t = window.__upscale_tokens;
        extractTokensFromWiz();

        const bl = t.bl || (window.WIZ_global_data && window.WIZ_global_data.cfb2h) || 'boq_labs-ai-sandbox-frontend_20260922.00_p0';
        const fSid = t.fSid || (window.WIZ_global_data && window.WIZ_global_data.FdrFJe) || '';
        const at = t.at || (window.WIZ_global_data && window.WIZ_global_data.SNlM0e) || '';
        const reqId = ++reqCounter;
        const sourcePath = encodeURIComponent(window.location.pathname) || t.sourcePath;
        const projectId = getProjectId() || t.projectId || '';

        const url = `https://flow.google.com/_/AiSandboxAngularFrontend/data/batchexecute?rpcids=SPrCad&source-path=${sourcePath}&bl=${encodeURIComponent(bl)}&f.sid=${encodeURIComponent(fSid)}&hl=en&_reqid=${reqId}&rt=c`;

        console.log(`[Auto-Upscaler] Dispatching SPrCad 2K for ${mediaId}:`, {
            url,
            projectId,
            sourcePath,
            fSid,
            bl,
            hasAt: !!at,
            atPreview: at ? at.substring(0, 16) + '...' : 'MISSING',
            tokenLen: freshRecaptchaToken ? freshRecaptchaToken.length : 0
        });

        // Inner payload format for SPrCad:
        // [mediaId, 1, [null, 22, null, null, null, projectId, null, null, null, null, [freshRecaptchaToken, 1]]]
        const rpcInnerData = [
            mediaId,
            1,
            [null, 22, null, null, null, projectId, null, null, null, null, [freshRecaptchaToken, 1]]
        ];
        const rpcEnvelope = [
            [
                ["SPrCad", JSON.stringify(rpcInnerData), null, "generic"]
            ]
        ];

        const body = `f.req=${encodeURIComponent(JSON.stringify(rpcEnvelope))}&at=${encodeURIComponent(at)}&`;

        // Clear used single-use recaptcha token so stale tokens are never replayed
        window.__upscale_tokens.recaptchaToken = '';

        return await window.fetch(url, {
            headers: {
                "accept": "*/*",
                "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
                "x-same-domain": "1"
            },
            body: body,
            method: "POST",
            mode: "cors",
            credentials: "include"
        });
    }

    async function sendBatchExecute1KUrl(mediaId) {
        const t = window.__upscale_tokens;
        extractTokensFromWiz();

        const bl = t.bl || (window.WIZ_global_data && window.WIZ_global_data.cfb2h) || 'boq_labs-ai-sandbox-frontend_20260922.00_p0';
        const fSid = t.fSid || (window.WIZ_global_data && window.WIZ_global_data.FdrFJe) || '';
        const at = t.at || (window.WIZ_global_data && window.WIZ_global_data.SNlM0e) || '';
        const reqId = ++reqCounter;
        const sourcePath = encodeURIComponent(window.location.pathname) || t.sourcePath;

        const url = `https://flow.google.com/_/AiSandboxAngularFrontend/data/batchexecute?rpcids=as29s&source-path=${sourcePath}&bl=${encodeURIComponent(bl)}&f.sid=${encodeURIComponent(fSid)}&hl=en&_reqid=${reqId}&rt=c`;

        // Payload format for as29s: [mediaId]
        const rpcInnerData = [mediaId];
        const rpcEnvelope = [
            [
                ["as29s", JSON.stringify(rpcInnerData), null, "generic"]
            ]
        ];

        const body = `f.req=${encodeURIComponent(JSON.stringify(rpcEnvelope))}&at=${encodeURIComponent(at)}&`;

        const res = await window.fetch(url, {
            headers: {
                "accept": "*/*",
                "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
                "x-same-domain": "1"
            },
            body: body,
            method: "POST",
            mode: "cors",
            credentials: "include"
        });

        if (!res.ok) {
            throw new Error(`as29s RPC returned HTTP ${res.status}`);
        }

        const text = await res.text();
        const match = text.match(/(https:[\\/]+flow-content\.google[\\/]+image[\\/][a-zA-Z0-9-]+[^"'\s]+)/);
        if (match && match[1]) {
            return match[1]
                .replace(/\\u003d/gi, '=')
                .replace(/\\u0026/gi, '&')
                .replace(/\\u002f/gi, '/')
                .replace(/\\/g, '');
        }

        return null;
    }

    function findTileForMediaId(mediaId) {
        const cb = document.querySelector(`.upscaler-checkbox[value="${mediaId}"]`);
        if (cb) {
            const tile = cb.closest('flow-image-tile') || cb.closest('flow-tile-container') || cb.closest('.container') || cb.parentElement?.parentElement;
            if (tile) return tile;
        }
        const img = document.querySelector(`img[data-media-id="${mediaId}"]`) ||
                    document.querySelector(`img[src*="${mediaId}"]`);
        if (img) {
            return img.closest('flow-image-tile') || img.closest('flow-tile-container') || img.closest('.container') || img;
        }
        const anyEl = document.querySelector(`[data-media-id="${mediaId}"]`) ||
                      document.querySelector(`a[href*="${mediaId}"]`);
        if (anyEl) {
            return anyEl.closest('flow-image-tile') || anyEl.closest('flow-tile-container') || anyEl;
        }
        return null;
    }

    async function waitForOverlayElement(predicate, timeoutMs = 5000) {
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
            const found = predicate();
            if (found) return found;
            await sleep(100);
        }
        return null;
    }

    async function findAndScrollToTile(mediaId) {
        let tile = findTileForMediaId(mediaId);
        if (tile) {
            tile.scrollIntoView({ block: 'nearest', behavior: 'auto' });
            await sleep(150);
            return tile;
        }

        // Virtual scroll search
        const scroller = findScrollableContainer();
        const isWindow = (scroller === window || scroller === document.body || scroller === document.documentElement || scroller === document.scrollingElement);
        const getScrollTop = () => isWindow ? (window.pageYOffset || document.documentElement.scrollTop) : scroller.scrollTop;
        const setScrollTop = (val, behavior = 'auto') => isWindow ? window.scrollTo({ top: val, behavior }) : scroller.scrollTo({ top: val, behavior });
        const getScrollHeight = () => isWindow ? document.documentElement.scrollHeight : scroller.scrollHeight;
        const getClientHeight = () => isWindow ? window.innerHeight : scroller.clientHeight;

        const maxScroll = Math.max(0, getScrollHeight() - getClientHeight());
        let currentTop = getScrollTop();

        // 1. Search downwards from current position
        while (currentTop < maxScroll) {
            currentTop = Math.min(currentTop + 350, maxScroll);
            setScrollTop(currentTop, 'auto');
            await sleep(250);
            tile = findTileForMediaId(mediaId);
            if (tile) {
                tile.scrollIntoView({ block: 'nearest', behavior: 'auto' });
                await sleep(200);
                return tile;
            }
        }

        // 2. If not found downwards, rewind to top and search downwards
        setScrollTop(0, 'auto');
        await sleep(300);
        currentTop = 0;
        while (currentTop < maxScroll) {
            currentTop = Math.min(currentTop + 350, maxScroll);
            setScrollTop(currentTop, 'auto');
            await sleep(250);
            tile = findTileForMediaId(mediaId);
            if (tile) {
                tile.scrollIntoView({ block: 'nearest', behavior: 'auto' });
                await sleep(200);
                return tile;
            }
        }

        return null;
    }

    async function triggerNative2KUpscale(mediaId, targetFilename, timeoutMs = 60000) {
        return new Promise(async (resolve, reject) => {
            let timer = null;
            window.__active_upscale_download = {
                mediaId,
                targetFilename,
                resolve: (filename) => {
                    if (timer) clearTimeout(timer);
                    resolve(filename);
                },
                reject: (err) => {
                    if (timer) clearTimeout(timer);
                    reject(err);
                }
            };

            timer = setTimeout(() => {
                window.__active_upscale_download = null;
                reject(new Error(`Timeout (${timeoutMs / 1000}s) waiting for 2K upscale download for ${mediaId}`));
            }, timeoutMs);

            try {
                // Close any open overlays or menus
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
                await sleep(150);

                const tile = await findAndScrollToTile(mediaId);
                if (!tile) {
                    throw new Error(`Tile element for ${mediaId} not found in DOM`);
                }

                // Dispatch contextmenu on tile with retry for occluded/throttled background windows
                const dispatchContextMenu = () => {
                    const rect = tile.getBoundingClientRect();
                    const evt = new MouseEvent('contextmenu', {
                        bubbles: true,
                        cancelable: true,
                        view: window,
                        button: 2,
                        buttons: 2,
                        clientX: rect.left + rect.width / 2,
                        clientY: rect.top + rect.height / 2
                    });
                    tile.dispatchEvent(evt);
                };

                dispatchContextMenu();

                // Wait for context menu to render and find "Download"
                let downloadBtn = await waitForOverlayElement(() => {
                    return Array.from(document.querySelectorAll('.cdk-overlay-container *'))
                        .find(el => el.textContent && el.textContent.trim() === 'Download' && el.children.length === 0)
                        ?.closest('button, [role="menuitem"], .mat-mdc-menu-item, div');
                }, 3500);

                if (!downloadBtn) {
                    console.log(`[Auto-Upscaler] "Download" not found in 3.5s on ${mediaId} — retrying contextmenu...`);
                    dispatchContextMenu();
                    downloadBtn = await waitForOverlayElement(() => {
                        return Array.from(document.querySelectorAll('.cdk-overlay-container *'))
                            .find(el => el.textContent && el.textContent.trim() === 'Download' && el.children.length === 0)
                            ?.closest('button, [role="menuitem"], .mat-mdc-menu-item, div');
                    }, 4500);
                }

                if (!downloadBtn) throw new Error(`"Download" menu item not found for ${mediaId}`);

                // Check whether Download is a submenu trigger or a direct action button
                const isSubmenuTrigger = downloadBtn.classList.contains('mat-mdc-menu-item-submenu-trigger') ||
                                         downloadBtn.classList.contains('mat-menu-item-submenu-trigger') ||
                                         downloadBtn.getAttribute('aria-haspopup') === 'menu' ||
                                         !!downloadBtn.querySelector('.mat-mdc-menu-submenu-icon, [class*="submenu-icon"]');

                if (!isSubmenuTrigger) {
                    console.log(`[Auto-Upscaler] "Download" item on ${mediaId} is a direct button (no 2K submenu trigger) — skipping 2K`);
                    window.__active_upscale_download = null;
                    if (timer) clearTimeout(timer);
                    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
                    resolve({ status: 'skipped_no_2k' });
                    return;
                }

                // It has a submenu: click or dispatch mouseenter to open submenu
                downloadBtn.click();

                // Wait up to 4s for 2K submenu to render
                const btn2k = await waitForOverlayElement(() => {
                    const spans = Array.from(document.querySelectorAll('.cdk-overlay-container *'))
                        .filter(e => e.children.length === 0 && e.textContent.trim() === '2K');
                    return spans.map(s => s.closest('button, [role="menuitem"], .mat-mdc-menu-item, div')).find(Boolean) || spans[0];
                }, 4000);

                if (!btn2k) {
                    console.log(`[Auto-Upscaler] "2K" submenu item not found on ${mediaId} — skipping 2K`);
                    window.__active_upscale_download = null;
                    if (timer) clearTimeout(timer);
                    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
                    resolve({ status: 'skipped_no_2k' });
                    return;
                }

                btn2k.click();
                console.log(`[Auto-Upscaler] Dispatched native 2K click for ${mediaId}, awaiting download...`);
            } catch (err) {
                window.__active_upscale_download = null;
                if (timer) clearTimeout(timer);
                reject(err);
            }
        });
    }

    function parseBatchExecuteResponse(responseText) {
        if (!responseText) return null;

        // Strategy 1: Direct regex extraction of JPEG base64 (handles escaped/unescaped quotes and slashes)
        const b64RegexMatch = responseText.match(/(\\?\/9j\\?\/[a-zA-Z0-9+/=_\\]{100,})/);
        if (b64RegexMatch && b64RegexMatch[1]) {
            return b64RegexMatch[1].replace(/\\/g, '');
        }

        // Strategy 2: Extract from SPrCad envelope using regex
        try {
            const sPrCadMatch = responseText.match(/\["wrb\.fr","SPrCad","(.*?)(?<!\\)",/s);
            if (sPrCadMatch) {
                const unescaped = JSON.parse(`"${sPrCadMatch[1]}"`);
                const inner = JSON.parse(unescaped);
                if (Array.isArray(inner)) {
                    for (const item of inner) {
                        if (typeof item === 'string' && item.startsWith('/9j/')) {
                            return item;
                        }
                    }
                }
            }
        } catch (e) {}

        // Strategy 3: Chunk-based parsing
        try {
            const cleaned = responseText.replace(/^\)\]\}'\s*/, '');
            const chunks = cleaned.split(/\n\d+\n/).filter(Boolean);
            for (const chunk of chunks) {
                try {
                    const parsed = JSON.parse(chunk);
                    if (Array.isArray(parsed)) {
                        for (const item of parsed) {
                            if (Array.isArray(item) && item[1] === 'SPrCad' && typeof item[2] === 'string') {
                                const inner = JSON.parse(item[2]);
                                if (Array.isArray(inner)) {
                                    for (const sub of inner) {
                                        if (typeof sub === 'string' && sub.startsWith('/9j/')) return sub;
                                    }
                                }
                            }
                        }
                    }
                } catch (e) {}
            }
        } catch (e) {}

        return null;
    }

    let lastSuccessfulDownload = null; // { mediaId, filename, time }

    function findScrollableContainer() {
        const v = document.querySelector('cdk-virtual-scroll-viewport');
        if (v && v.scrollHeight > v.clientHeight) return v;

        const anyTile = document.querySelector('.virtual-item-container, .batch-container, flow-image-tile, flow-tile-container');
        if (anyTile) {
            let p = anyTile.parentElement;
            while (p && p !== document.body) {
                const style = window.getComputedStyle(p);
                const overflow = style.overflowY || style.overflow;
                if (['auto', 'scroll'].includes(overflow) && p.scrollHeight > p.clientHeight) {
                    return p;
                }
                p = p.parentElement;
            }
        }

        const main = document.querySelector('main') || document.querySelector('flow-collection-view');
        if (main && main.scrollHeight > main.clientHeight) return main;

        return document.scrollingElement || document.documentElement || document.body || window;
    }

    const downloadBase64 = (base64Data, filename) => {
        try {
            const byteCharacters = atob(base64Data);
            const byteNumbers = new Uint8Array(byteCharacters.length);
            for (let i = 0; i < byteCharacters.length; i++) {
                byteNumbers[i] = byteCharacters.charCodeAt(i);
            }
            const blob = new Blob([byteNumbers], { type: 'image/jpeg' });
            const blobUrl = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = blobUrl;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => window.URL.revokeObjectURL(blobUrl), 15000);
        } catch (e) {
            const a = document.createElement('a');
            a.href = 'data:image/jpeg;base64,' + base64Data;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        }
    };

    const downloadUrl = async (url, filename) => {
        const opts = url.includes('flow-content.google') ? { credentials: 'omit' } : {};
        const r = await window.fetch(url, opts);
        if (!r.ok) {
            throw new Error(`HTTP ${r.status} fetching ${url}`);
        }
        const blob = await r.blob();
        const blobUrl = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => window.URL.revokeObjectURL(blobUrl), 10000);
    };

    const downloadText = (content, filename) => {
        const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
        const blobUrl = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => window.URL.revokeObjectURL(blobUrl), 10000);
    };

    // Writes image-filename.ext.json sidecar using either cached metadata or DOM extraction (with 120ms browser download pacing)
    const writeSidecar = async (mediaId, imageFilename, upscaled, cachedMeta) => {
        const meta = (cachedMeta && cachedMeta.prompt) ? cachedMeta : getImageMetadata(mediaId);
        downloadText(buildJson(meta, upscaled), `${imageFilename}.json`);
        await sleep(120);
    };

    // Deduplicated source images cache (tracked across session)
    const downloadedSourceIds = new Set();

    async function downloadUniqueSources(meta) {
        if (!meta || !meta.sourceItems || meta.sourceItems.length === 0) return 0;
        let count = 0;
        for (const item of meta.sourceItems) {
            if (!item.id || !item.url) continue;
            if (downloadedSourceIds.has(item.id)) {
                console.log(`[Auto-Upscaler] Source image ${item.id} already downloaded in session, skipping.`);
                continue;
            }
            downloadedSourceIds.add(item.id);
            const filename = `GoogleFlow_Source_${item.id}.jpg`;
            console.log(`[Auto-Upscaler] Downloading unique source: ${filename}`);
            try {
                await downloadUrl(item.url, filename);
                count++;
                await sleep(120);
            } catch (e) {
                console.error(`[Auto-Upscaler] Error downloading source ${item.id}:`, e);
            }
        }
        return count;
    }

    async function runContinuousCollectionDownloader(activeBtn) {
        const do2k = cbDownload2k.checked;
        const do1k = cbDownload1k.checked;
        const doSources = cbDownloadSources.checked;
        const isMetadataOnly = (do2k || do1k) && cbMetaOnly.checked;
        if (!do2k && !do1k && !doSources) {
            alert("Please enable at least one resolution or download option (2K Upscaled, Default 1K, or Sources).");
            return;
        }

        const t = window.__upscale_tokens;
        extractTokensFromWiz();
        const isAuthReady = !!(t.at || t.authToken);
        if (do1k && !isAuthReady && !isMetadataOnly) {
            alert("Cannot download 1K yet! Wait for Auth token to turn green (✅).");
            return;
        }

        const originalBtnText = (!do2k && !do1k && doSources)
            ? 'Auto Scroll & Download Sources Only'
            : (isMetadataOnly
                ? (doSources ? 'Auto Scroll & Save Meta/Sources' : 'Auto Scroll & Save Metadata')
                : 'Auto Scroll & Download Collection');
        const originalBtnColor = '#4CAF50';

        window.__is_auto_downloader_running = true;
        window.__stop_auto_downloader = false;

        activeBtn.disabled = false;
        activeBtn.style.backgroundColor = '#E53935';
        activeBtn.innerText = 'Stop Auto-Downloader (0)';

        statusCard.style.backgroundColor = '#1a1a1a';
        statusCard.style.borderColor = '#333';
        statusCard.style.color = '#ccc';
        statusCard.textContent = 'Starting batch-by-batch collection...';

        const processedMediaIds = new Set();
        const hydratedBatches = new WeakSet();
        let totalDownloaded = 0;
        let lastSuccessfulDownload = null;
        let lastActivityTime = Date.now();
        const IDLE_COMPLETION_MS = 12000; // 12 seconds of no new batches found -> complete collection run

        const scroller = findScrollableContainer();
        const getScrollTop = () => {
            if (scroller && scroller !== window && scroller !== document.body && scroller !== document.documentElement && scroller.scrollTop > 0) {
                return scroller.scrollTop;
            }
            return window.pageYOffset || (document.documentElement ? document.documentElement.scrollTop : 0) || (document.body ? document.body.scrollTop : 0) || 0;
        };
        const setScrollTop = (val, behavior = 'auto') => {
            if (scroller && scroller !== window && scroller !== document.body && scroller !== document.documentElement) {
                try { scroller.scrollTop = val; } catch (e) {}
                if (typeof scroller.scrollTo === 'function') {
                    try { scroller.scrollTo({ top: val, behavior }); } catch (e) {}
                }
                scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
            }
            try { window.scrollTo({ top: val, behavior }); } catch (e) {}
            if (document.documentElement) document.documentElement.scrollTop = val;
            if (document.body) document.body.scrollTop = val;
            window.dispatchEvent(new Event('scroll', { bubbles: true }));
        };
        const getClientHeight = () => window.innerHeight || (scroller ? scroller.clientHeight : 800);

        function performScrollStep(step = 300) {
            let scrolledAny = false;
            // 1. Primary scroller element (instant deterministic step, no double scroll)
            if (scroller && scroller !== window && scroller !== document.body && scroller !== document.documentElement) {
                try {
                    const before = scroller.scrollTop;
                    scroller.scrollTop = before + step;
                    if (scroller.scrollTop !== before) scrolledAny = true;
                    scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
                } catch (e) {}
            }

            // 2. Additional scrollable containers in DOM (CDK virtual scroll viewports or main)
            const candidateScrollables = document.querySelectorAll('cdk-virtual-scroll-viewport, main, flow-collection-view, [class*="project"], [class*="collection"], [class*="grid"]');
            for (const el of candidateScrollables) {
                if (el !== scroller && el.scrollHeight > el.clientHeight) {
                    try {
                        const before = el.scrollTop;
                        el.scrollTop = before + step;
                        if (el.scrollTop !== before) scrolledAny = true;
                        el.dispatchEvent(new Event('scroll', { bubbles: true }));
                    } catch (e) {}
                }
            }

            // 3. Window / document fallback
            if (!scrolledAny) {
                try {
                    window.scrollBy({ top: step, behavior: 'auto' });
                } catch (e) {
                    if (document.documentElement) document.documentElement.scrollTop += step;
                }
            }
            window.dispatchEvent(new Event('scroll', { bubbles: true }));
        }

        // Rewind to top if currently scrolled down so earlier batches aren't skipped
        const initialTop = getScrollTop();
        if (initialTop > 60) {
            statusCard.textContent = 'Rewinding to top of collection...';
            console.log(`[Auto-Upscaler] Rewinding to top (from ${initialTop})...`);
            setScrollTop(0, 'auto');
            await sleep(900);
        }

        function extractMediaIdFromElement(el) {
            if (!el) return '';
            const cb = el.classList?.contains('upscaler-checkbox') ? el : el.querySelector?.('.upscaler-checkbox');
            if (cb && cb.value) return cb.value;

            if (el.dataset?.mediaId) return el.dataset.mediaId;
            const dataEl = el.querySelector?.('[data-media-id]');
            if (dataEl) {
                const id = dataEl.dataset.mediaId || dataEl.getAttribute('data-media-id');
                if (id) return id;
            }

            const imgs = el.tagName === 'IMG' ? [el] : Array.from(el.querySelectorAll?.('img') || []);
            for (const img of imgs) {
                const alt = (img.getAttribute('alt') || '').toLowerCase();
                if (alt.includes('ingredient')) continue;
                if (img.closest('.ingredients-list, flow-ingredient-chip, flow-image-ingredient-chip, [class*="ingredient"]')) continue;

                const src = img.src || img.getAttribute('src') || '';
                if (!src) continue;

                const match = src.match(/name=([0-9a-fA-F-]{36})/i) ||
                              src.match(/\/image\/([0-9a-fA-F-]{36})/i) ||
                              src.match(/\/([0-9a-fA-F-]{36})(?:[/?&#]|$)/i) ||
                              src.match(/name=([0-9a-fA-F-]+)/i);
                if (match && match[1]) return match[1];
            }
            return '';
        }

        function getTileElementsInBatch(batchEl) {
            if (!batchEl) return [];
            let tiles = Array.from(batchEl.querySelectorAll('flow-image-tile'));
            if (tiles.length === 0) {
                tiles = Array.from(batchEl.querySelectorAll('flow-tile-container'));
            }
            if (tiles.length === 0) {
                const imgs = Array.from(batchEl.querySelectorAll('img')).filter(img => {
                    const alt = (img.getAttribute('alt') || '').toLowerCase();
                    if (alt.includes('ingredient')) return false;
                    if (img.closest('.ingredients-list, flow-ingredient-chip, flow-image-ingredient-chip, [class*="ingredient"]')) return false;
                    return true;
                });
                tiles = imgs.map(img => img.closest('.container, a') || img.parentElement).filter(Boolean);
            }
            return [...new Set(tiles)];
        }

        function getVisibleUnprocessedBatches() {
            scanAndInjectTileCheckboxes();
            const vh = getClientHeight();
            const rawBatches = Array.from(document.querySelectorAll('.batch-container, flow-generation-row'));
            const batchCandidates = rawBatches.length > 0
                ? rawBatches
                : Array.from(document.querySelectorAll('.virtual-item-container, [data-item-index]'));

            const validBatches = [];
            const seenBatchEls = new Set();

            for (const batchEl of batchCandidates) {
                if (seenBatchEls.has(batchEl)) continue;
                seenBatchEls.add(batchEl);

                const rect = batchEl.getBoundingClientRect();
                if (rect.height <= 0 || rect.width <= 0) continue;
                // Only work on batches currently visible in or entering the screen
                if (rect.bottom < 10 || rect.top > vh + 60) continue;

                const tileEls = getTileElementsInBatch(batchEl);
                const needsHydration = !hydratedBatches.has(batchEl);
                const hasUnprocessed = tileEls.some(t => {
                    const mid = extractMediaIdFromElement(t);
                    return (!mid && needsHydration) || (mid && !processedMediaIds.has(mid));
                });

                if (hasUnprocessed || (tileEls.length === 0 && needsHydration)) {
                    validBatches.push({ batchEl, top: rect.top });
                }
            }

            // Sort batches top-to-bottom
            validBatches.sort((a, b) => a.top - b.top);
            return validBatches.map(b => b.batchEl);
        }

        async function hydrateAndCollectBatch(batchEl) {
            if (!batchEl) return { batchEl: null, meta: { prompt: '', model: '', created: '', sources: [], sourceItems: [] }, tiles: [] };

            // 1. If the batch is partially cut off near top or bottom of screen, scroll it into clean view
            const rect = batchEl.getBoundingClientRect();
            const vh = getClientHeight();
            if (rect.top < 40 || rect.bottom > vh - 40) {
                batchEl.scrollIntoView({ block: 'center', behavior: 'auto' });
                await sleep(500);
            }

            // 2. If not yet hydrated, poll up to 2000ms until all tile slots in this batch load their mediaId and prompt
            if (!hydratedBatches.has(batchEl)) {
                const startWait = Date.now();
                while (Date.now() - startWait < 2000) {
                    scanAndInjectTileCheckboxes();
                    const tileEls = getTileElementsInBatch(batchEl);
                    if (tileEls.length > 0) {
                        const resolvedCount = tileEls.filter(t => !!extractMediaIdFromElement(t)).length;
                        const metaCheck = extractMetadataFromBatch(batchEl);
                        if (resolvedCount === tileEls.length && metaCheck.prompt) {
                            break;
                        }
                    }
                    await sleep(150);
                }
                hydratedBatches.add(batchEl);
            }

            scanAndInjectTileCheckboxes();
            const finalTileEls = getTileElementsInBatch(batchEl);
            const tiles = [];
            const seenInBatch = new Set();

            for (const tileEl of finalTileEls) {
                const mid = extractMediaIdFromElement(tileEl);
                if (mid && !seenInBatch.has(mid)) {
                    seenInBatch.add(mid);
                    tiles.push({
                        mediaId: mid,
                        tile: tileEl,
                        img: tileEl.querySelector('img')
                    });
                }
            }

            // Sort tiles in batch top-to-bottom, left-to-right
            tiles.sort((a, b) => {
                const rA = a.tile.getBoundingClientRect();
                const rB = b.tile.getBoundingClientRect();
                if (Math.abs(rA.top - rB.top) > 25) return rA.top - rB.top;
                return rA.left - rB.left;
            });

            const meta = extractMetadataFromBatch(batchEl);
            return { batchEl, meta, tiles };
        }

        while (true) {
            if (window.__stop_auto_downloader) {
                console.log('[Auto-Upscaler] Continuous download stopped by user.');
                statusCard.textContent = `⏹ Stopped by user.\nTotal processed: ${totalDownloaded} images.`;
                break;
            }

            const candidateBatches = getVisibleUnprocessedBatches();

            if (candidateBatches.length > 0) {
                const topBatchEl = candidateBatches[0];
                const batchData = await hydrateAndCollectBatch(topBatchEl);
                const unprocessedInBatch = batchData.tiles.filter(t => !processedMediaIds.has(t.mediaId));

                if (unprocessedInBatch.length > 0) {
                    lastActivityTime = Date.now();
                    const batchMeta = batchData.meta;
                    const batchIdsPreview = unprocessedInBatch.map(t => t.mediaId.slice(0, 8)).join(', ');
                    console.log(`[Auto-Upscaler] Collected batch (${unprocessedInBatch.length} images): [${batchIdsPreview}] | Prompt: "${(batchMeta.prompt || '').slice(0, 45)}..."`);

                    // --- FAST BATCH MODE: Metadata-Only or Sources-Only ---
                    if (isMetadataOnly || (!do2k && !do1k && doSources)) {
                        // Build shared JSON strings once for the entire batch
                        const batchJson2k = (isMetadataOnly && do2k) ? buildJson(batchMeta, true) : null;
                        const batchJson1k = (isMetadataOnly && do1k) ? buildJson(batchMeta, false) : null;

                        for (let bIdx = 0; bIdx < unprocessedInBatch.length; bIdx++) {
                            if (window.__stop_auto_downloader) break;
                            const item = unprocessedInBatch[bIdx];
                            const mediaId = item.mediaId;

                            processedMediaIds.add(mediaId);
                            totalDownloaded++;

                            activeBtn.innerText = isMetadataOnly
                                ? `Stop (${totalDownloaded} meta saved)`
                                : `Stop (${totalDownloaded} processed)`;
                            statusCard.textContent = `Batch (${bIdx + 1}/${unprocessedInBatch.length}): [${batchIdsPreview}]\nSaved total: ${totalDownloaded} images`;

                            if (isMetadataOnly) {
                                if (batchJson2k) {
                                    downloadText(batchJson2k, `GoogleFlow_2K_${mediaId}.jpg.json`);
                                    await sleep(120);
                                }
                                if (batchJson1k) {
                                    downloadText(batchJson1k, `GoogleFlow_1K_${mediaId}.jpg.json`);
                                    await sleep(120);
                                }
                            }

                            lastSuccessfulDownload = {
                                mediaId: mediaId,
                                filename: isMetadataOnly ? `GoogleFlow_metadata_${mediaId}.json` : `GoogleFlow_sources_${mediaId}`,
                                time: new Date().toLocaleTimeString()
                            };

                            const cb = document.querySelector(`.upscaler-checkbox[value="${mediaId}"]`);
                            const targetOverlay = (cb && cb.parentElement) || item.tile?.querySelector('.upscaler-tile-overlay');
                            if (targetOverlay) targetOverlay.style.backgroundColor = 'rgba(76, 175, 80, 0.8)';
                            if (cb) {
                                cb.checked = false;
                                updateSelectedCount();
                            }
                        }

                        // Download unique sources once for the entire batch
                        if (doSources && !window.__stop_auto_downloader) {
                            await downloadUniqueSources(batchMeta);
                        }

                        lastActivityTime = Date.now();
                        // Calm settle pause after finishing the batch before moving to the next visible batch
                        await sleep(350);
                        continue;
                    }

                    // --- FULL IMAGE DOWNLOAD MODE (processes tile-by-tile within the hydrated batch) ---
                    const item = unprocessedInBatch[0];
                    const mediaId = item.mediaId;

                    processedMediaIds.add(mediaId);
                    totalDownloaded++;

                    activeBtn.innerText = `Stop (${totalDownloaded} downloaded)`;
                    statusCard.textContent = `Downloaded: ${totalDownloaded - 1} images so far\nCurrently processing: ${mediaId.slice(0, 8)}...`;
                    console.log(`[Auto-Upscaler] Continuous Download #${totalDownloaded}: ${mediaId}`);

                    if (doSources) {
                        await downloadUniqueSources(batchMeta);
                    }

                    let success2k = false;
                    let skipped2k = false;
                    let success1k = false;
                    let downloadedFilename = '';

                    // 1. Process 2K if requested
                    if (do2k) {
                        try {
                            const targetFilename = `GoogleFlow_2K_${mediaId}.jpg`;
                            const res2k = await triggerNative2KUpscale(mediaId, targetFilename, 60000);
                            if (res2k && res2k.status === 'skipped_no_2k') {
                                console.log(`[Auto-Upscaler] Image ${mediaId} does not support 2K upscaling (direct Download button).`);
                                skipped2k = true;
                            } else if (res2k && typeof res2k === 'string') {
                                downloadedFilename = res2k;
                                console.log(`[Auto-Upscaler] 2K Success for ${mediaId}: ${downloadedFilename}`);
                                await writeSidecar(mediaId, downloadedFilename, true, batchMeta);
                                success2k = true;
                                lastSuccessfulDownload = {
                                    mediaId: mediaId,
                                    filename: downloadedFilename,
                                    time: new Date().toLocaleTimeString()
                                };
                            } else {
                                console.error(`[Auto-Upscaler] 2K Upscale failed for ${mediaId}: No download recorded`);
                            }
                        } catch (err2k) {
                            console.error(`[Auto-Upscaler] 2K Upscale error on ${mediaId}:`, err2k);
                        }
                    }

                    // 2. Process 1K if requested
                    if (do1k) {
                        if (do2k && !success2k && !skipped2k) {
                            // 2K failed on an actual error (not a model without 2K support), skip 1K
                        } else {
                            try {
                                if (do2k && success2k) {
                                    const interSleep = computeWaitMs(getSuccessOffset(), SUCCESS_WAIT_RAND_MIN, SUCCESS_WAIT_RAND_MAX);
                                    console.log(`[Auto-Upscaler] Inter-resolution throttle — pausing ${interSleep}ms between 2K and 1K for ${mediaId}...`);
                                    await sleep(interSleep);
                                }
                                console.log(`[Auto-Upscaler] Downloading 1K default for ${mediaId}...`);
                                const imageFilename = `GoogleFlow_1K_${mediaId}.jpg`;
                                let oneKUrl = (window.__media_to_cdn_url && window.__media_to_cdn_url[mediaId]) || null;
                                if (!oneKUrl && (window.location.hostname.includes('flow.google.com') || t.at)) {
                                    try {
                                        oneKUrl = await sendBatchExecute1KUrl(mediaId);
                                    } catch (e) {}
                                }
                                if (!oneKUrl && item.img && item.img.src) {
                                    oneKUrl = item.img.src.includes('=s') ? item.img.src.replace(/=s\d+[^/]*$/, '=s0') : item.img.src;
                                }
                                if (!oneKUrl) {
                                    throw new Error(`Could not determine 1K URL for ${mediaId}`);
                                }
                                await downloadUrl(oneKUrl, imageFilename);
                                await writeSidecar(mediaId, imageFilename, false, batchMeta);
                                console.log(`[Auto-Upscaler] 1K Success for ${mediaId}`);
                                success1k = true;
                                lastSuccessfulDownload = {
                                    mediaId: mediaId,
                                    filename: imageFilename,
                                    time: new Date().toLocaleTimeString()
                                };
                            } catch (err1k) {
                                console.error(`[Auto-Upscaler] 1K Download error on ${mediaId}:`, err1k);
                            }
                        }
                    }

                    // Handle Failure: Auto-stop immediately
                    const failed2k = do2k && !success2k && (!skipped2k || !do1k);
                    const failed1k = do1k && !success1k;
                    if (failed2k || failed1k) {
                        const cb = document.querySelector(`.upscaler-checkbox[value="${mediaId}"]`);
                        const targetOverlay = (cb && cb.parentElement) || item.tile?.querySelector('.upscaler-tile-overlay');
                        if (targetOverlay) targetOverlay.style.backgroundColor = 'rgba(244, 67, 54, 0.8)';

                        const lastInfoText = lastSuccessfulDownload
                            ? `${lastSuccessfulDownload.filename} at ${lastSuccessfulDownload.time}`
                            : 'None';

                        statusCard.style.backgroundColor = '#3b1818';
                        statusCard.style.borderColor = '#F44336';
                        statusCard.style.color = '#ff9999';
                        statusCard.textContent = `❌ STOPPED ON FAILURE!\nFailed on: ${mediaId.slice(0, 8)} (${failed2k ? '2K failed' : '1K failed'})\nDownloaded so far: ${totalDownloaded - 1}\nLast success: ${lastInfoText}`;

                        activeBtn.innerText = `Stopped (${totalDownloaded - 1} downloaded)`;
                        activeBtn.style.backgroundColor = '#F44336';
                        activeBtn.disabled = false;
                        window.__is_auto_downloader_running = false;
                        window.__stop_auto_downloader = false;
                        return;
                    }

                    // Success visual
                    const cb = document.querySelector(`.upscaler-checkbox[value="${mediaId}"]`);
                    const targetOverlay = (cb && cb.parentElement) || item.tile?.querySelector('.upscaler-tile-overlay');
                    if (targetOverlay) targetOverlay.style.backgroundColor = 'rgba(76, 175, 80, 0.8)';
                    if (cb) {
                        cb.checked = false;
                        updateSelectedCount();
                    }

                    activeBtn.innerText = `Stop (${totalDownloaded} downloaded)`;
                    statusCard.style.backgroundColor = '#1a1a1a';
                    statusCard.style.borderColor = '#333';
                    statusCard.style.color = '#ccc';
                    statusCard.textContent = `Downloaded: ${totalDownloaded} images so far\nLast: ${lastSuccessfulDownload ? lastSuccessfulDownload.filename : mediaId.slice(0, 8)}`;

                    // Throttle between images
                    const sleepTime = computeWaitMs(getSuccessOffset(), SUCCESS_WAIT_RAND_MIN, SUCCESS_WAIT_RAND_MAX);
                    console.log(`[Auto-Upscaler] Success throttle — sleeping for ${sleepTime}ms...`);
                    await sleep(sleepTime);

                    lastActivityTime = Date.now();
                    continue;
                }
            }

            // All visible batches in current viewport processed!
            const idleMs = Date.now() - lastActivityTime;
            if (idleMs >= IDLE_COMPLETION_MS) {
                console.log(`[Auto-Upscaler] No new batches found in ${Math.round(idleMs / 1000)}s — finishing collection as complete.`);
                break;
            }

            const remainingSec = Math.max(1, Math.ceil((IDLE_COMPLETION_MS - idleMs) / 1000));

            // Advance viewport downwards calmly by ~280-320px and give Angular 1200ms to mount & hydrate next batch
            const step = Math.min(Math.max(Math.floor(getClientHeight() * 0.38), 240), 320);
            console.log(`[Auto-Upscaler] Advancing viewport down by ${step}px to next batch (idle countdown: ${remainingSec}s)...`);
            statusCard.textContent = `Saved: ${totalDownloaded} | Scrolling to next batch (${remainingSec}s)...`;

            performScrollStep(step);

            // Wait 1200ms to allow Angular CDK virtual scroll to mount and hydrate newly visible batch rows
            await sleep(1200);
        }

        const wasUserStopped = window.__stop_auto_downloader;
        window.__is_auto_downloader_running = false;
        window.__stop_auto_downloader = false;

        if (!wasUserStopped) {
            // Finished entire collection cleanly!
            activeBtn.innerText = `Done! (${totalDownloaded} downloaded)`;
            activeBtn.style.backgroundColor = '#4CAF50';
            activeBtn.disabled = false;

            statusCard.style.backgroundColor = '#1b381b';
            statusCard.style.borderColor = '#4CAF50';
            statusCard.style.color = '#81C784';
            statusCard.textContent = `✅ Collection complete!\nTotal ${isMetadataOnly ? 'metadata sidecars saved' : 'downloaded'}: ${totalDownloaded} images.`;

            setTimeout(() => {
                activeBtn.innerText = originalBtnText;
                activeBtn.style.backgroundColor = originalBtnColor;
            }, 6000);
        } else {
            activeBtn.innerText = originalBtnText;
            activeBtn.style.backgroundColor = originalBtnColor;
            activeBtn.disabled = false;
        }
    }

    async function processMediaList(itemsList, activeBtn) {
        if (!itemsList || itemsList.length === 0) {
            alert("No images to process.");
            return;
        }

        const do2k = cbDownload2k.checked;
        const do1k = cbDownload1k.checked;
        const doSources = cbDownloadSources.checked;
        const isMetadataOnly = (do2k || do1k) && cbMetaOnly.checked;

        if (!do2k && !do1k && !doSources) {
            alert("Please enable at least one resolution or download option (2K Upscaled, Default 1K, or Sources).");
            return;
        }

        const t = window.__upscale_tokens;
        extractTokensFromWiz();
        const isAuthReady = !!(t.at || t.authToken);
        if (do1k && !isAuthReady && !isMetadataOnly) {
            alert("Cannot download 1K yet! Wait for Auth token to turn green (✅).");
            return;
        }

        const originalBtnText = (!do2k && !do1k && doSources)
            ? ((activeBtn === btnDownloadCollection) ? 'Auto Scroll & Download Sources Only' : 'Download Sources Only (Selected)')
            : (isMetadataOnly
                ? (doSources ? ((activeBtn === btnDownloadCollection) ? 'Auto Scroll & Save Meta/Sources' : 'Save Meta & Sources (Selected)') : ((activeBtn === btnDownloadCollection) ? 'Auto Scroll & Save Metadata' : 'Save Metadata (Selected)'))
                : ((activeBtn === btnDownloadCollection) ? 'Auto Scroll & Download Collection' : 'Upscale / Download Selected'));
        const originalBtnColor = (activeBtn === btnDownloadCollection) ? '#4CAF50' : '#2196F3';

        activeBtn.innerText = `Processing 0 / ${itemsList.length}...`;
        activeBtn.style.backgroundColor = '#FFC107';
        activeBtn.disabled = true;

        statusCard.style.backgroundColor = '#1a1a1a';
        statusCard.style.borderColor = '#333';
        statusCard.style.color = '#ccc';
        statusCard.textContent = `Starting batch (${itemsList.length} items)...`;

        const makePayload = (mediaId, freshToken, resolution) => {
            const p = {
                mediaId: mediaId,
                clientContext: {
                    recaptchaContext: {
                        token: freshToken,
                        applicationType: "RECAPTCHA_APPLICATION_TYPE_WEB"
                    },
                    projectId: getProjectId(),
                    tool: "PINHOLE",
                    userPaygateTier: "PAYGATE_TIER_ONE",
                    sessionId: t.sessionId
                }
            };
            if (resolution) {
                p.targetResolution = resolution;
            }
            return p;
        };

        const sendRequest = async (payload) => {
            return await window.fetch("https://aisandbox-pa.googleapis.com/v1/flow/upsampleImage", {
                headers: {
                    "accept": "*/*",
                    "authorization": t.authToken,
                    "content-type": "text/plain;charset=UTF-8",
                },
                body: JSON.stringify(payload),
                method: "POST",
                mode: "cors"
            });
        };

        for (let i = 0; i < itemsList.length; i++) {
            const item = itemsList[i];
            const mediaId = item.mediaId;
            const cb = item.checkboxEl || document.querySelector(`.upscaler-checkbox[value="${mediaId}"]`);
            const countLabel = `${i + 1} out of ${itemsList.length}`;
            activeBtn.innerText = isMetadataOnly ? `Saving meta ${countLabel}...` : `Processing ${countLabel}...`;
            console.log(`[Auto-Upscaler] Processing ${mediaId} (${countLabel})...`);

            if (isMetadataOnly) {
                const meta = item.meta || getImageMetadata(mediaId);
                let savedAny = false;
                if (do2k) {
                    await writeSidecar(mediaId, `GoogleFlow_2K_${mediaId}.jpg`, true, meta);
                    console.log(`[Auto-Upscaler] Wrote 2K metadata sidecar for ${mediaId}`);
                    savedAny = true;
                }
                if (do1k) {
                    await writeSidecar(mediaId, `GoogleFlow_1K_${mediaId}.jpg`, false, meta);
                    console.log(`[Auto-Upscaler] Wrote 1K metadata sidecar for ${mediaId}`);
                    savedAny = true;
                }
                if (doSources) {
                    const srcCount = await downloadUniqueSources(meta);
                    if (srcCount > 0) savedAny = true;
                }
                if (savedAny) {
                    if (cb) cb.checked = false;
                    lastSuccessfulDownload = {
                        mediaId: mediaId,
                        filename: `GoogleFlow_metadata_${mediaId}.json`,
                        time: new Date().toLocaleTimeString()
                    };
                    updateSelectedCount();
                }
                // Instant, zero sleep between metadata or source downloads
                continue;
            }

            if (!do2k && !do1k && doSources) {
                const meta = item.meta || getImageMetadata(mediaId);
                await downloadUniqueSources(meta);
                if (cb) cb.checked = false;
                lastSuccessfulDownload = {
                    mediaId: mediaId,
                    filename: `GoogleFlow_sources_${mediaId}`,
                    time: new Date().toLocaleTimeString()
                };
                updateSelectedCount();
                // Instant, zero sleep between source downloads
                continue;
            }

            if (doSources) {
                const meta = item.meta || getImageMetadata(mediaId);
                await downloadUniqueSources(meta);
            }

            let success2k = false;
            let skipped2k = false;
            let success1k = false;
            let currentDownloadedFilename = '';

            // 1. Process 2K Upscale if requested
            if (do2k) {
                try {
                    console.log(`[Auto-Upscaler] Triggering native 2K upscale for ${mediaId}...`);
                    const targetFilename = `GoogleFlow_2K_${mediaId}.jpg`;
                    const res2k = await triggerNative2KUpscale(mediaId, targetFilename, 60000);
                    if (res2k && res2k.status === 'skipped_no_2k') {
                        console.log(`[Auto-Upscaler] Image ${mediaId} does not support 2K upscaling (direct Download button).`);
                        skipped2k = true;
                    } else if (res2k && typeof res2k === 'string') {
                        const downloadedFilename = res2k;
                        console.log(`[Auto-Upscaler] 2K Success for ${mediaId}: ${downloadedFilename}`);
                        await writeSidecar(mediaId, downloadedFilename, true, item.meta);
                        success2k = true;
                        currentDownloadedFilename = downloadedFilename;
                        lastSuccessfulDownload = {
                            mediaId: mediaId,
                            filename: downloadedFilename,
                            time: new Date().toLocaleTimeString()
                        };
                    } else {
                        console.error(`[Auto-Upscaler] 2K Upscale failed for ${mediaId}: No download recorded`);
                    }
                } catch (err2k) {
                    console.error(`[Auto-Upscaler] 2K Upscale error on ${mediaId}:`, err2k);
                }
            }

            // 2. Process Default 1K if requested
            if (do1k) {
                // If 2K was requested and failed on an actual error (not a model without 2K support), do not proceed to 1K
                if (do2k && !success2k && !skipped2k) {
                    // 2K failed, skip 1K
                } else {
                    try {
                        if (do2k && success2k) {
                            const interSleep = computeWaitMs(getSuccessOffset(), SUCCESS_WAIT_RAND_MIN, SUCCESS_WAIT_RAND_MAX);
                            console.log(`[Auto-Upscaler] Inter-resolution throttle — pausing ${interSleep}ms between 2K and 1K for ${mediaId}...`);
                            await sleep(interSleep);
                        }
                        console.log(`[Auto-Upscaler] Downloading 1K default for ${mediaId}...`);
                        const imageFilename = `GoogleFlow_1K_${mediaId}.jpg`;
                        let oneKUrl = (window.__media_to_cdn_url && window.__media_to_cdn_url[mediaId]) || null;

                        // Try getting official signed CDN URL via as29s RPC on flow.google.com
                        if (!oneKUrl && (window.location.hostname.includes('flow.google.com') || t.at)) {
                            try {
                                oneKUrl = await sendBatchExecute1KUrl(mediaId);
                                if (oneKUrl) {
                                    window.__media_to_cdn_url = window.__media_to_cdn_url || {};
                                    window.__media_to_cdn_url[mediaId] = oneKUrl;
                                    console.log(`[Auto-Upscaler] Obtained signed 1K CDN URL via as29s for ${mediaId}`);
                                }
                            } catch (errAs29s) {
                                console.warn(`[Auto-Upscaler] as29s RPC failed for ${mediaId}, trying fallback:`, errAs29s);
                            }
                        }

                        // Fallback: Check DOM img src or legacy URL
                        if (!oneKUrl) {
                            const img = document.querySelector(`img[data-media-id="${mediaId}"]`) ||
                                        document.querySelector(`img[alt="Generated image"][src*="name=${mediaId}"]`) ||
                                        document.querySelector(`img[src*="name=${mediaId}"]`) ||
                                        document.querySelector(`img[src*="${mediaId}"]`);
                            if (img && img.src) {
                                // On flow.google.com, asb URLs have =s<size> (e.g. =s512-rw); replacing with =s0 gives original full-res
                                oneKUrl = img.src.includes('=s') ? img.src.replace(/=s\d+[^/]*$/, '=s0') : img.src;
                            } else {
                                const anyImg = document.querySelector('img[src*="media.getMediaUrlRedirect"]');
                                if (anyImg && anyImg.src) {
                                    try {
                                        const u = new URL(anyImg.src);
                                        oneKUrl = `${u.origin}${u.pathname}?name=${mediaId}`;
                                    } catch (e) {}
                                } else {
                                    oneKUrl = `${window.location.origin}/fx/api/trpc/media.getMediaUrlRedirect?name=${mediaId}`;
                                }
                            }
                        }

                        if (!oneKUrl) {
                            throw new Error(`Could not determine 1K URL for ${mediaId}`);
                        }

                        await downloadUrl(oneKUrl, imageFilename);
                        await writeSidecar(mediaId, imageFilename, false, item.meta);
                        console.log(`[Auto-Upscaler] 1K Success for ${mediaId}`);
                        success1k = true;
                        currentDownloadedFilename = imageFilename;
                        lastSuccessfulDownload = {
                            mediaId: mediaId,
                            filename: imageFilename,
                            time: new Date().toLocaleTimeString()
                        };
                    } catch (err1k) {
                        console.error(`[Auto-Upscaler] 1K Download error on ${mediaId}:`, err1k);
                    }
                }
            }

            // Determine if this item failed
            // If 2K was skipped because the model lacks 2K submenu, that is not a failure if 1K is enabled and succeeded
            const failed2k = do2k && !success2k && (!skipped2k || !do1k);
            const failed1k = do1k && !success1k;
            const isFailure = failed2k || failed1k;

            const targetOverlay = (cb && cb.parentElement) || document.querySelector(`.upscaler-checkbox[value="${mediaId}"]`)?.parentElement;

            if (isFailure) {
                // Highlight failed tile in red
                if (targetOverlay) {
                    targetOverlay.style.backgroundColor = 'rgba(244, 67, 54, 0.8)';
                }

                // Stop immediately, do NOT wait failure offset, and display last successful info
                const lastInfoText = lastSuccessfulDownload
                    ? `${lastSuccessfulDownload.filename} at ${lastSuccessfulDownload.time}`
                    : 'None';

                statusCard.style.backgroundColor = '#3b1818';
                statusCard.style.borderColor = '#F44336';
                statusCard.style.color = '#ff9999';
                statusCard.textContent = `❌ STOPPED ON FAILURE!\nItem: ${countLabel}\nFailed image: ${mediaId.slice(0, 8)} (${failed2k ? '2K failed' : '1K failed'})\nLast success: ${lastInfoText}`;

                console.error(`[Auto-Upscaler] Auto-stopped on failure for ${mediaId} (${countLabel}). Last successfully downloaded:`, lastSuccessfulDownload);

                activeBtn.innerText = `Stopped: ${countLabel}`;
                activeBtn.style.backgroundColor = '#F44336';
                activeBtn.disabled = false;
                return;
            }

            // On success:
            if (targetOverlay) {
                targetOverlay.style.backgroundColor = 'rgba(76, 175, 80, 0.8)';
            }
            if (cb) {
                cb.checked = false;
                updateSelectedCount();
            }

            const lastSuccessStr = lastSuccessfulDownload ? `${lastSuccessfulDownload.filename} (${lastSuccessfulDownload.time})` : currentDownloadedFilename;
            statusCard.style.backgroundColor = '#1a1a1a';
            statusCard.style.borderColor = '#333';
            statusCard.style.color = '#ccc';
            statusCard.textContent = `Processed: ${countLabel}\nLast downloaded: ${lastSuccessStr}`;

            // Throttle between requests (unless it's the last one)
            if (i < itemsList.length - 1) {
                const sleepTime = computeWaitMs(getSuccessOffset(), SUCCESS_WAIT_RAND_MIN, SUCCESS_WAIT_RAND_MAX);
                console.log(`[Auto-Upscaler] Success throttle — sleeping for ${sleepTime}ms...`);
                await sleep(sleepTime);
            }
        }

        activeBtn.innerText = `Completed (${itemsList.length} out of ${itemsList.length})`;
        activeBtn.style.backgroundColor = '#4CAF50';
        activeBtn.disabled = false;

        const finalInfoText = isMetadataOnly
            ? `Metadata sidecars saved for ${itemsList.length} items.`
            : (lastSuccessfulDownload ? `${lastSuccessfulDownload.filename} (${lastSuccessfulDownload.time})` : 'All items processed');
        statusCard.style.backgroundColor = '#1b381b';
        statusCard.style.borderColor = '#4CAF50';
        statusCard.style.color = '#81C784';
        statusCard.textContent = `✅ Completed ${itemsList.length} out of ${itemsList.length} items!\n${isMetadataOnly ? 'Status: ' : 'Last downloaded: '}${finalInfoText}`;

        setTimeout(() => {
            activeBtn.innerText = originalBtnText;
            activeBtn.style.backgroundColor = originalBtnColor;
        }, 3500);
    }

    btnUpscale.onclick = async () => {
        const checkedBoxes = Array.from(document.querySelectorAll('.upscaler-checkbox:checked'));
        if (checkedBoxes.length === 0) {
            alert("No images selected.");
            return;
        }

        const itemsList = checkedBoxes.map(cb => ({
            mediaId: cb.value,
            checkboxEl: cb,
            meta: getImageMetadata(cb.value)
        }));

        await processMediaList(itemsList, btnUpscale);
    };

    btnDownloadCollection.onclick = async () => {
        if (window.__is_auto_downloader_running) {
            window.__stop_auto_downloader = true;
            btnDownloadCollection.innerText = 'Stopping...';
            btnDownloadCollection.disabled = true;
            return;
        }
        await runContinuousCollectionDownloader(btnDownloadCollection);
    };

    function updateStatusUI() {
        extractTokensFromWiz();
        const hasAuth = !!(window.__upscale_tokens.at || window.__upscale_tokens.authToken);
        const hasRecaptcha = !!(
            window.__upscale_tokens.recaptchaToken ||
            (window.grecaptcha && window.grecaptcha.enterprise && getRecaptchaSiteKey())
        );

        if (hasAuth) {
            statusAuth.textContent = '✅';
            statusAuth.style.color = '#4CAF50';
        } else {
            statusAuth.textContent = '❌';
            statusAuth.style.color = '#f44336';
        }

        if (hasRecaptcha) {
            statusRecaptcha.textContent = '✅';
            statusRecaptcha.style.color = '#4CAF50';
        } else {
            statusRecaptcha.textContent = '❌';
            statusRecaptcha.style.color = '#f44336';
        }
    }

    let lastCheckedBox = null;

    function scanAndInjectTileCheckboxes() {
        const selector = [
            'img[data-media-id]:not([data-upscaler-injected])',
            'flow-image-tile img:not([data-upscaler-injected])',
            'flow-tile-container img:not([data-upscaler-injected])',
            'img[src*="media.getMediaUrlRedirect"]:not([data-upscaler-injected])',
            'img[alt="Tile displaying a user\'s image"]:not([data-upscaler-injected])'
        ].join(', ');

        const images = document.querySelectorAll(selector);
        images.forEach(img => {
            // Only generated images, skip ingredient thumbnails
            const alt = (img.getAttribute('alt') || '').toLowerCase();
            if (alt.includes('ingredient')) return;
            if (img.closest('.ingredients-list, flow-ingredient-chip, flow-image-ingredient-chip, [class*="ingredient"]')) return;

            let mediaId = img.dataset.mediaId || img.getAttribute('data-media-id') || '';
            if (!mediaId && img.src) {
                const match = img.src.match(/name=([0-9a-f-]+)/i);
                if (match) mediaId = match[1];
            }
            if (!mediaId && img.src) {
                const match = img.src.match(/\/([0-9a-f-]{36})/i);
                if (match) mediaId = match[1];
            }
            if (!mediaId) return;

            img.setAttribute('data-upscaler-injected', 'true');

            // Workflow ID = captured from network mapping, or the UUID in the tile's edit link href
            let workflowId = window.__media_to_workflow[mediaId] || '';
            if (!workflowId) {
                const editLink = img.closest('a[href*="/edit/"]');
                if (editLink) {
                    const wm = editLink.getAttribute('href').match(/\/edit\/([0-9a-f-]+)/i);
                    if (wm) workflowId = wm[1];
                }
            }
            if (!workflowId) {
                const elWithWf = img.closest('[data-workflow-id]');
                if (elWithWf) workflowId = elWithWf.getAttribute('data-workflow-id');
            }

            // Target tile container (works for flow-grid-tile-container, flow-tile-container, and legacy <a>)
            let container = img.closest('flow-tile-container') ||
                            img.closest('.container') ||
                            img.closest('flow-image-tile') ||
                            img.closest('a') ||
                            img.parentElement;
            if (!container) return;

            // Avoid duplicate overlays in the same tile container
            if (container.querySelector(`.upscaler-checkbox[value="${mediaId}"]`)) return;

            if (window.getComputedStyle(container).position === 'static') {
                container.style.position = 'relative';
            }

            // Create an overlay box
            const overlay = document.createElement('div');
            overlay.className = 'upscaler-tile-overlay';
            Object.assign(overlay.style, {
                position: 'absolute',
                bottom: '6px',
                left: '6px',
                backgroundColor: 'rgba(0, 0, 0, 0.85)',
                color: '#fff',
                padding: '3px 6px',
                fontSize: '11px',
                borderRadius: '4px',
                zIndex: '1000',
                fontFamily: 'monospace',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                pointerEvents: 'auto',
                boxShadow: '0 2px 6px rgba(0, 0, 0, 0.5)',
                border: '1px solid rgba(255, 255, 255, 0.2)',
            });

            const idText = document.createElement('span');
            idText.innerText = mediaId.substring(0, 8);

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.className = 'upscaler-checkbox';
            checkbox.value = mediaId;
            if (workflowId) checkbox.dataset.workflowId = workflowId;
            checkbox.style.cursor = 'pointer';
            checkbox.style.width = '14px';
            checkbox.style.height = '14px';
            checkbox.style.margin = '0';
            checkbox.onclick = function(e) {
                e.stopPropagation();

                if (e.shiftKey && lastCheckedBox) {
                    const allBoxes = Array.from(document.querySelectorAll('.upscaler-checkbox'));
                    const start = allBoxes.indexOf(lastCheckedBox);
                    const end = allBoxes.indexOf(this);

                    if (start > -1 && end > -1) {
                        const min = Math.min(start, end);
                        const max = Math.max(start, end);
                        for (let i = min; i <= max; i++) {
                            if (!allBoxes[i].disabled) allBoxes[i].checked = this.checked;
                        }
                    }
                }
                lastCheckedBox = this;
                updateSelectedCount();
            };

            overlay.appendChild(checkbox);
            overlay.appendChild(idText);
            container.appendChild(overlay);
        });

        // Keep the counter accurate even when tiles are added/removed by virtualization
        updateSelectedCount();
    }

    // 1. Scan DOM for generated images and overlay UI directly on them
    setInterval(() => {
        mountControlPanel(); // keep panel mounted across SPA route changes & hydration
        updateStatusUI();   // keep auth and recaptcha indicators synchronized
        dismissTrashSnackbars(); // auto-suppress trash toasts if enabled
        scanAndInjectTileCheckboxes();
    }, 1000);

    // 2. Intercept XMLHttpRequest to capture live tokens from Google Flow's native requests
    const originalXhrOpen = XMLHttpRequest.prototype.open;
    const originalXhrSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function(method, url, ...rest) {
        this.__flowReqUrl = url;
        this.__flowReqMethod = method;
        return originalXhrOpen.apply(this, [method, url, ...rest]);
    };
    XMLHttpRequest.prototype.send = function(body) {
        try {
            const reqUrl = this.__flowReqUrl ? String(this.__flowReqUrl) : '';
            if (reqUrl.includes('batchexecute')) {
                const u = new URL(reqUrl, window.location.origin);
                const bl = u.searchParams.get('bl');
                if (bl) window.__upscale_tokens.bl = bl;
                const fSid = u.searchParams.get('f.sid');
                if (fSid) window.__upscale_tokens.fSid = fSid;
                const sp = u.searchParams.get('source-path');
                if (sp) window.__upscale_tokens.sourcePath = encodeURIComponent(sp);

                if (typeof body === 'string') {
                    const atMatch = body.match(/at=([^&]+)/);
                    if (atMatch) {
                        window.__upscale_tokens.at = decodeURIComponent(atMatch[1]);
                        updateStatusUI();
                    }
                    const rcMatch = body.match(/0cAF[a-zA-Z0-9_-]+/);
                    if (rcMatch) {
                        console.log('[Auto-Upscaler] Intercepted reCAPTCHA token from XHR body (length: ' + rcMatch[0].length + ')');
                        window.__upscale_tokens.recaptchaToken = rcMatch[0];
                        updateStatusUI();
                    }
                }
            }
        } catch (e) {}
        return originalXhrSend.apply(this, arguments);
    };

    // 3. Intercept fetch to steal tokens and payload
    const originalFetch = window.fetch;
    window.fetch = async function(...args) {
        const [url, options] = args;

        let reqUrl = '';
        if (typeof url === 'string') {
            reqUrl = url;
        } else if (url && url.url) {
            reqUrl = url.url;
        } else if (url && url.href) {
            reqUrl = url.href;
        }

        if (reqUrl) {
            // Intercept BOQ batchexecute tokens on flow.google.com
            if (reqUrl.includes('batchexecute')) {
                try {
                    const u = new URL(reqUrl, window.location.origin);
                    const bl = u.searchParams.get('bl');
                    if (bl) window.__upscale_tokens.bl = bl;
                    const fSid = u.searchParams.get('f.sid');
                    if (fSid) window.__upscale_tokens.fSid = fSid;
                    const sp = u.searchParams.get('source-path');
                    if (sp) window.__upscale_tokens.sourcePath = encodeURIComponent(sp);
                } catch (e) {}

                if (options && typeof options.body === 'string') {
                    // Extract XSRF 'at' token from form-urlencoded body
                    const atMatch = options.body.match(/at=([^&]+)/);
                    if (atMatch) {
                        window.__upscale_tokens.at = decodeURIComponent(atMatch[1]);
                        updateStatusUI();
                    }
                    // Extract enterprise recaptcha token if present in body
                    const rcMatch = options.body.match(/0cAF[a-zA-Z0-9_-]+/);
                    if (rcMatch) {
                        console.log('[Auto-Upscaler] Intercepted reCAPTCHA token from fetch body (length: ' + rcMatch[0].length + ')');
                        window.__upscale_tokens.recaptchaToken = rcMatch[0];
                        updateStatusUI();
                    }
                }
            }

            // Intercept headers (Auth) from ANY request that has it
            if (options && options.headers) {
                const headersObj = options.headers instanceof Headers ? Object.fromEntries(options.headers.entries()) : options.headers;

                const auth = headersObj['authorization'] || headersObj['Authorization'];
                if (auth) {
                    window.__upscale_tokens.authToken = auth;
                    updateStatusUI();
                }
            }

            // Intercept body (Session ID, Recaptcha) from aisandbox-pa requests
            if (reqUrl.includes('aisandbox-pa.googleapis.com') && options && typeof options.body === 'string') {
                try {
                    const bodyObj = JSON.parse(options.body);
                    if (bodyObj.clientContext) {
                        if (bodyObj.clientContext.projectId) window.__upscale_tokens.projectId = bodyObj.clientContext.projectId;
                        if (bodyObj.clientContext.sessionId) window.__upscale_tokens.sessionId = bodyObj.clientContext.sessionId;
                        if (bodyObj.clientContext.recaptchaContext && bodyObj.clientContext.recaptchaContext.token) {
                            window.__upscale_tokens.recaptchaToken = bodyObj.clientContext.recaptchaContext.token;
                            updateStatusUI();
                        }
                    }
                } catch(e) {}
            }
        }

        const response = await originalFetch.apply(this, args);

        // Intercept response data to map workflowId <-> mediaId for deletion
        try {
            if (response && response.ok && (reqUrl.includes('aisandbox-pa.googleapis.com') || reqUrl.includes('flowWorkflows'))) {
                const clone = response.clone();
                clone.json().then(data => {
                    findWorkflowMappings(data);
                }).catch(() => {});
            }
        } catch (e) {}

        // Sniff as29s responses for flow-content.google 1K image CDN URLs
        try {
            if (response && response.ok && (reqUrl.includes('as29s') || (options && typeof options.body === 'string' && options.body.includes('as29s')))) {
                const clone = response.clone();
                clone.text().then(text => {
                    const match = text.match(/(https:[\\/]+flow-content\.google[\\/]+image[\\/][a-zA-Z0-9-]+[^"'\s]+)/);
                    if (match && match[1]) {
                        const cdnUrl = match[1]
                            .replace(/\\u003d/gi, '=')
                            .replace(/\\u0026/gi, '&')
                            .replace(/\\u002f/gi, '/')
                            .replace(/\\/g, '');
                        const idMatch = cdnUrl.match(/image\/([0-9a-fA-F-]+)/);
                        if (idMatch) {
                            window.__media_to_cdn_url = window.__media_to_cdn_url || {};
                            window.__media_to_cdn_url[idMatch[1]] = cdnUrl;
                            console.log(`[Auto-Upscaler] Intercepted 1K CDN URL for ${idMatch[1]}`);
                        }
                    }
                }).catch(() => {});
            }
        } catch (e) {}

        return response;
    };

})();
