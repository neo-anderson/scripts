// ==UserScript==
// @name         Reddit Filter
// @namespace    https://github.com/neo-anderson/scripts
// @version      1.4
// @description  Filter Reddit posts by minimum likes, hide promoted posts and ads, and quickly save or hide posts.
// @match        *://*.reddit.com/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addStyle
// @grant        GM_registerMenuCommand
// @grant        GM_addValueChangeListener
// ==/UserScript==

(function () {
  'use strict';

  // ── Settings ────────────────────────────────────────────────────────────────
  const DEFAULTS = { minLikes: 0, hideAfterSave: false, iconMode: true, adblock: true };

  let currentMinLikes = GM_getValue('minLikes', DEFAULTS.minLikes);
  let currentHideAfterSave = GM_getValue('hideAfterSave', DEFAULTS.hideAfterSave);
  let currentIconMode = GM_getValue('iconMode', DEFAULTS.iconMode);
  let currentAdblock = GM_getValue('adblock', DEFAULTS.adblock);

  function applySetting(key, value) {
    if (key === 'minLikes') currentMinLikes = value;
    if (key === 'hideAfterSave') currentHideAfterSave = value;
    if (key === 'adblock') currentAdblock = value;
    if (key === 'iconMode') {
      const changed = currentIconMode !== value;
      currentIconMode = value;
      if (changed) resetButtons();
    }
  }

  // Keep other open Reddit tabs in sync (equivalent of storage.onChanged).
  if (typeof GM_addValueChangeListener === 'function') {
    for (const key of Object.keys(DEFAULTS)) {
      GM_addValueChangeListener(key, (_name, _old, newValue) => {
        applySetting(key, newValue);
        processPosts();
      });
    }
  }

  // ── Styles ──────────────────────────────────────────────────────────────────
  GM_addStyle(`
    /* ── Hide promoted posts & ads ── */
    html.rf-adblock-active shreddit-ad-post,
    html.rf-adblock-active shreddit-ad-post + hr,
    html.rf-adblock-active shreddit-post[promoted],
    html.rf-adblock-active shreddit-post[promoted] + hr,
    html.rf-adblock-active shreddit-post:has(.promoted-label),
    html.rf-adblock-active shreddit-post:has(.promoted-label) + hr,
    html.rf-adblock-active shreddit-comments-page-ad,
    html.rf-adblock-active shreddit-comment-tree-ad,
    html.rf-adblock-active shreddit-comment-tree-ads,
    html.rf-adblock-active shreddit-sidebar-ad,
    html.rf-adblock-active .promotedlink {
      display: none !important;
    }

    /* ── Post alignment fix ── */
    shreddit-post { position: relative; }

    /* ── Button container ── */
    .rf-bottom-container {
      position: absolute;
      bottom: 12px;
      right: 16px;
      z-index: 100;
      display: flex;
      gap: 6px;
      align-items: center;
    }

    /* ── Base button ── */
    .rf-btn {
      background-color: rgba(242, 244, 245, 0.92);
      color: #1c1c1c;
      border: 1px solid transparent;
      border-radius: 999px;
      padding: 6px 14px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 0.2s, transform 0.1s, opacity 0.2s;
      display: flex;
      align-items: center;
      justify-content: center;
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
      line-height: 1;
    }

    /* ── Icon-only variant ── */
    .rf-icon-btn {
      width: 32px;
      height: 32px;
      padding: 0;
      border-radius: 50%;
      background-color: rgba(242, 244, 245, 0.92);
    }
    .rf-icon-btn svg { display: block; flex-shrink: 0; }

    /* ── Dark mode ── */
    @media (prefers-color-scheme: dark) {
      .rf-btn {
        background-color: rgba(39, 39, 41, 0.92);
        color: #d7dadc;
      }
    }

    /* ── Hover states ── */
    .rf-btn:hover:not(:disabled) { transform: scale(1.08); }
    .rf-hide-btn:hover:not(:disabled) { background-color: rgba(220, 53, 69, 0.9); color: #fff; }
    .rf-hide-btn:hover:not(:disabled) svg { stroke: #fff; }
    .rf-save-btn:hover:not(:disabled) { background-color: rgba(40, 167, 69, 0.9); color: #fff; }
    .rf-save-btn:hover:not(:disabled) svg { stroke: #fff; }

    /* ── States ── */
    .rf-btn:disabled { opacity: 0.5; cursor: default; }
    .rf-btn-success { background-color: #28a745 !important; color: #fff !important; }
    .rf-btn-success svg { stroke: #fff; fill: #fff; }
  `);

  // ── Icons ───────────────────────────────────────────────────────────────────
  const ICON_HIDE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24"/>
    <line x1="1" y1="1" x2="23" y2="23"/>
  </svg>`;

  const ICON_SAVE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z"/>
  </svg>`;

  const ICON_SAVE_FILLED = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z"/>
  </svg>`;

  // ── CSRF Token ──────────────────────────────────────────────────────────────
  function getCsrfToken() {
    const match = document.cookie
      .split('; ')
      .find(c => c.startsWith('csrf_token='));
    return match ? match.split('=')[1] : null;
  }

  // ── Post ID Extraction ──────────────────────────────────────────────────────
  function getPostId(post) {
    const directId = post.getAttribute('id') ||
                     post.getAttribute('fullname') ||
                     post.getAttribute('post-id') ||
                     post.getAttribute('data-fullname');
    if (directId && directId.startsWith('t3_')) return directId;

    const link = post.querySelector('a[data-ks-id]');
    if (link) {
      const ksId = link.getAttribute('data-ks-id');
      if (ksId && ksId.startsWith('t3_')) return ksId;
    }

    const permalink = post.getAttribute('permalink') || post.getAttribute('content-href');
    if (permalink) {
      const match = permalink.match(/comments\/([a-z0-9]+)/);
      if (match) return `t3_${match[1]}`;
    }

    return null;
  }

  // ── GraphQL API Calls ───────────────────────────────────────────────────────
  async function graphql(operation, input) {
    const csrf = getCsrfToken();
    if (!csrf) throw new Error('CSRF token not found in cookies');

    const res = await fetch('https://www.reddit.com/svc/shreddit/graphql', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ operation, variables: { input }, csrf_token: csrf }),
    });

    if (!res.ok) throw new Error(`${operation} failed: ${res.status}`);
    const data = await res.json();
    if (data.errors && data.errors.length > 0) throw new Error(data.errors[0].message);
    return data;
  }

  const hidePost = postId => graphql('UpdatePostHideState', { postId, hideState: 'HIDDEN' });
  const savePost = postId => graphql('UpdatePostSaveState', { postId, saveState: 'SAVED' });

  // ── Fade out helper ─────────────────────────────────────────────────────────
  function fadeOutPost(post) {
    post.dataset.rfHidden = 'true'; // so later filter passes don't un-hide it
    post.style.transition = 'opacity 0.3s ease, max-height 0.3s ease';
    post.style.opacity = '0';
    post.style.maxHeight = '0';
    post.style.overflow = 'hidden';
    setTimeout(() => { post.style.display = 'none'; }, 300);
  }

  // ── Button Injection ────────────────────────────────────────────────────────
  function setIdle(btn, iconMode, icon, label) {
    if (iconMode) btn.innerHTML = icon;
    else btn.textContent = label;
  }

  function injectOverlayButtons(post, isSavedPage) {
    const iconMode = currentIconMode;
    const container = document.createElement('div');
    container.className = 'rf-bottom-container';

    // ── Hide button ──
    const hideBtn = document.createElement('button');
    hideBtn.className = `rf-btn rf-hide-btn${iconMode ? ' rf-icon-btn' : ''}`;
    setIdle(hideBtn, iconMode, ICON_HIDE, 'Hide');
    if (iconMode) {
      hideBtn.title = 'Hide post';
      hideBtn.setAttribute('aria-label', 'Hide post');
    }

    hideBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();

      const postId = getPostId(post);
      if (!postId) { console.error('RedditFilter: Could not extract post ID'); return; }

      hideBtn.innerHTML = '⟳';
      hideBtn.disabled = true;

      try {
        await hidePost(postId);
        fadeOutPost(post);
      } catch (err) {
        console.error('RedditFilter: Hide failed', err);
        setIdle(hideBtn, iconMode, ICON_HIDE, 'Hide');
        hideBtn.disabled = false;
      }
    });
    container.appendChild(hideBtn);

    // ── Save button (not on the saved page) ──
    if (!isSavedPage) {
      const saveBtn = document.createElement('button');
      saveBtn.className = `rf-btn rf-save-btn${iconMode ? ' rf-icon-btn' : ''}`;
      setIdle(saveBtn, iconMode, ICON_SAVE, 'Save');
      if (iconMode) {
        saveBtn.title = 'Save post';
        saveBtn.setAttribute('aria-label', 'Save post');
      }

      saveBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();

        const postId = getPostId(post);
        if (!postId) { console.error('RedditFilter: Could not extract post ID'); return; }

        saveBtn.innerHTML = '⟳';
        saveBtn.disabled = true;

        try {
          await savePost(postId);
          setIdle(saveBtn, iconMode, ICON_SAVE_FILLED, '✓ Saved');
          saveBtn.classList.add('rf-btn-success');

          if (currentHideAfterSave) {
            await hidePost(postId);
            fadeOutPost(post);
          }
        } catch (err) {
          console.error('RedditFilter: Save failed', err);
          setIdle(saveBtn, iconMode, ICON_SAVE, 'Save');
          saveBtn.disabled = false;
        }
      });
      container.appendChild(saveBtn);
    }

    post.appendChild(container);
  }

  // Re-render buttons (used when icon mode changes).
  function resetButtons() {
    document.querySelectorAll('shreddit-post[data-rf-processed]').forEach(post => {
      post.querySelectorAll(':scope > .rf-bottom-container').forEach(c => c.remove());
      delete post.dataset.rfProcessed;
    });
  }

  // ── Ad Removal ──────────────────────────────────────────────────────────────
  const AD_CONTAINER_SELECTOR = [
    'shreddit-ad-post',
    'shreddit-post[promoted]',
    'shreddit-comments-page-ad',
    'shreddit-comment-tree-ad',
    'shreddit-comment-tree-ads',
    'shreddit-sidebar-ad',
    '.promotedlink',
  ].join(', ');

  const AD_INDICATOR_SELECTOR = [
    '.promoted-label',
    'shreddit-dynamic-ad-link',
    '[slot="ad-format-content"]',
  ].join(', ');

  function isPostPage() {
    return /^\/(?:(?:r|user|u)\/[^/]+\/)?comments\//.test(window.location.pathname);
  }

  function hideAdElement(el) {
    if (!el || el.dataset.rfAdHidden) return;
    el.dataset.rfAdHidden = 'true';
    el.style.display = 'none';
    if (el.nextElementSibling && el.nextElementSibling.tagName === 'HR') {
      el.nextElementSibling.dataset.rfAdHidden = 'true';
      el.nextElementSibling.style.display = 'none';
    }
  }

  function restoreAds() {
    document.querySelectorAll('[data-rf-ad-hidden]').forEach(el => {
      delete el.dataset.rfAdHidden;
      if (!el.dataset.rfHidden) {
        el.style.display = '';
      }
    });
  }

  function hideAds() {
    document.querySelectorAll(AD_CONTAINER_SELECTOR).forEach(hideAdElement);

    document.querySelectorAll(AD_INDICATOR_SELECTOR).forEach(indicator => {
      const container =
        indicator.closest(AD_CONTAINER_SELECTOR) ||
        indicator.closest('shreddit-post') ||
        indicator.closest('article');
      if (
        container &&
        !container.querySelector('shreddit-post:not([promoted]), shreddit-comment, shreddit-comment-tree')
      ) {
        hideAdElement(container);
      }
    });
  }

  // ── Process Posts ───────────────────────────────────────────────────────────
  function processPosts() {
    const onPostPage = isPostPage();
    const adblockActive = currentAdblock && !onPostPage;
    document.documentElement.classList.toggle('rf-adblock-active', adblockActive);

    if (adblockActive) {
      hideAds();
    } else {
      restoreAds();
    }

    const isSavedPage = window.location.pathname.includes('/saved');
    const posts = document.querySelectorAll('shreddit-post');

    posts.forEach(post => {
      if (post.dataset.rfHidden || post.dataset.rfAdHidden) return;

      // Hide promoted posts (ads) including shadow-DOM labeled variants
      if (
        adblockActive &&
        (post.hasAttribute('promoted') || post.shadowRoot?.querySelector('.promoted-label'))
      ) {
        hideAdElement(post);
        return;
      }

      // Min-likes filtering (skip on saved and individual post pages)
      if (!isSavedPage && !onPostPage) {
        const scoreAttr = post.getAttribute('score');
        if (scoreAttr !== null) {
          const score = parseInt(scoreAttr, 10);
          if (!isNaN(score) && score < currentMinLikes) {
            post.style.display = 'none';
            return;
          } else {
            post.style.display = '';
          }
        }
      } else {
        post.style.display = '';
      }

      // Inject buttons once per post
      if (!post.dataset.rfProcessed) {
        post.dataset.rfProcessed = 'true';
        injectOverlayButtons(post, isSavedPage);
      }
    });
  }

  // ── Settings Panel (replaces the extension popup) ───────────────────────────
  let settingsHost = null;

  function openSettings() {
    if (settingsHost) settingsHost.remove();

    settingsHost = document.createElement('div');
    settingsHost.style.cssText = 'position:fixed;inset:0;z-index:2147483647;';
    const root = settingsHost.attachShadow({ mode: 'open' });

    root.innerHTML = `
      <style>
        .backdrop {
          position: fixed; inset: 0; background: rgba(0,0,0,0.4);
          display: flex; align-items: center; justify-content: center;
        }
        .panel {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          width: 220px; padding: 14px; border-radius: 8px;
          background: #fff; color: #1c1c1c; box-shadow: 0 8px 30px rgba(0,0,0,0.3);
        }
        @media (prefers-color-scheme: dark) {
          .panel { background: #1a1a1b; color: #d7dadc; }
          input[type="number"] { background: #272729; color: #d7dadc; border: 1px solid #444; }
        }
        h3 { margin: 0 0 12px; display: flex; justify-content: space-between; align-items: center; }
        .close { background: none; border: none; font-size: 18px; cursor: pointer; color: inherit; padding: 0; }
        label[for="minLikes"] { display: block; font-size: 13px; margin-bottom: 4px; }
        input[type="number"] { width: 100%; padding: 5px; margin-bottom: 12px; box-sizing: border-box; }
        .toggle-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
        .toggle-label { font-size: 13px; }
        .toggle { position: relative; display: inline-block; width: 36px; height: 20px; flex-shrink: 0; }
        .toggle input { opacity: 0; width: 0; height: 0; }
        .toggle-slider {
          position: absolute; inset: 0; background-color: #ccc; border-radius: 20px;
          cursor: pointer; transition: background-color 0.2s;
        }
        .toggle-slider::before {
          content: ''; position: absolute; width: 14px; height: 14px; left: 3px; top: 3px;
          background-color: white; border-radius: 50%; transition: transform 0.2s;
        }
        .toggle input:checked + .toggle-slider { background-color: #ff4500; }
        .toggle input:checked + .toggle-slider::before { transform: translateX(16px); }
        #saveBtn {
          width: 100%; padding: 8px; background-color: #ff4500; color: white;
          border: none; border-radius: 4px; cursor: pointer;
        }
        #saveBtn:hover { background-color: #e03d00; }
        #status { color: #28a745; font-size: 12px; margin: 10px 0 0; min-height: 15px; }
      </style>
      <div class="backdrop">
        <div class="panel" role="dialog" aria-label="Reddit Filter settings">
          <h3>Reddit Filter <button class="close" aria-label="Close">×</button></h3>

          <label for="minLikes">Minimum Likes:</label>
          <input type="number" id="minLikes" min="0">

          <div class="toggle-row">
            <label class="toggle-label" for="iconMode">Icon buttons</label>
            <label class="toggle">
              <input type="checkbox" id="iconMode">
              <span class="toggle-slider"></span>
            </label>
          </div>

          <div class="toggle-row">
            <label class="toggle-label" for="hideAfterSave">Hide after saving</label>
            <label class="toggle">
              <input type="checkbox" id="hideAfterSave">
              <span class="toggle-slider"></span>
            </label>
          </div>

          <div class="toggle-row">
            <label class="toggle-label" for="adblock">Block ads</label>
            <label class="toggle">
              <input type="checkbox" id="adblock">
              <span class="toggle-slider"></span>
            </label>
          </div>

          <button id="saveBtn">Save Settings</button>
          <p id="status"></p>
        </div>
      </div>
    `;

    const $ = sel => root.querySelector(sel);
    $('#minLikes').value = currentMinLikes;
    $('#iconMode').checked = currentIconMode;
    $('#hideAfterSave').checked = currentHideAfterSave;
    $('#adblock').checked = currentAdblock;

    const close = () => { settingsHost.remove(); settingsHost = null; };
    $('.close').addEventListener('click', close);
    $('.backdrop').addEventListener('click', e => { if (e.target === e.currentTarget) close(); });
    root.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

    $('#saveBtn').addEventListener('click', () => {
      const values = {
        minLikes: parseInt($('#minLikes').value, 10) || 0,
        iconMode: $('#iconMode').checked,
        hideAfterSave: $('#hideAfterSave').checked,
        adblock: $('#adblock').checked,
      };
      for (const [key, value] of Object.entries(values)) {
        GM_setValue(key, value);
        applySetting(key, value);
      }
      processPosts();
      $('#status').textContent = 'Options saved.';
      setTimeout(() => { if (settingsHost) $('#status').textContent = ''; }, 2000);
    });

    document.body.appendChild(settingsHost);
    $('#minLikes').focus();
  }

  GM_registerMenuCommand('Settings', openSettings);

  // ── DOM Observer for Infinite Scroll ────────────────────────────────────────
  const observer = new MutationObserver((mutations) => {
    for (const mut of mutations) {
      if (mut.addedNodes.length > 0) {
        processPosts();
        break;
      }
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });

  // ── Init ────────────────────────────────────────────────────────────────────
  processPosts();
})();
