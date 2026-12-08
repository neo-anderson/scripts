// ==UserScript==
// @name         Gemini Multi-Select & Bulk Delete
// @namespace    https://github.com/neo-anderson/scripts
// @version      1.0.0
// @description  Add checkboxes to Gemini sidebar chats to multi-select and bulk-delete them safely using Gemini's native UI delete flow.
// @match        https://gemini.google.com/*
// @run-at       document-idle
// @grant        GM_addStyle
// ==/UserScript==

(function () {
  'use strict';

  // ── Configuration & Selectors ───────────────────────────────────────────────
  const SELECTORS = {
    chatsSection: 'expandable-section[data-test-id="chats-expandable-section"]',
    chatHistoryList: 'div.chat-history-list',
    conversationsList: 'conversations-list[data-test-id="all-conversations"]',
    conversationItem: 'gem-nav-list-item[data-test-id="conversation"]',
    conversationLink: 'a.gem-nav-list-item, a[href]',
    conversationTitle: '.title-text',
    actionsMenuButton: '[data-test-id="actions-menu-button"] button',
    menuPanel: 'div[role="menu"].conversation-actions-menu, div[role="menu"].mat-mdc-menu-panel',
    deleteMenuItem: 'button[data-test-id="delete-button"]',
    dialogContainer: 'mat-dialog-container[role="dialog"]',
  };

  const TIMING = {
    mountActionsTimeoutMs: 3000,
    menuOpenTimeoutMs: 3000,
    dialogOpenTimeoutMs: 4000,
    deleteCompleteTimeoutMs: 10000,
    betweenItemsDelayMs: 450,
    pollIntervalMs: 50,
  };

  // ── State ───────────────────────────────────────────────────────────────────
  const selectedIds = new Set();
  let lastClickedId = null;
  let isDeleting = false;
  let cancelRequested = false;
  let awaitingConfirm = false;

  // ── Styles (uses Gemini's theme tokens for automatic dark/light mode) ───────
  const CSS = `
    #gmd-toolbar {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 6px 10px;
      margin: 4px 8px 6px 8px;
      border-radius: 10px;
      background: var(--gem-sys-color--surface-container-high, var(--gem-sys-color--surface-container, #282a2c));
      color: var(--gem-sys-color--on-surface, #e3e3e3);
      border: 1px solid var(--gem-sys-color--outline-variant, rgba(255, 255, 255, 0.12));
      font-family: inherit;
      font-size: 12px;
      line-height: 1.3;
      box-sizing: border-box;
    }

    #gmd-toolbar .gmd-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      min-height: 24px;
    }

    #gmd-toolbar .gmd-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    #gmd-toolbar .gmd-right {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    #gmd-toolbar .gmd-select-all-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      user-select: none;
      color: var(--gem-sys-color--on-surface, #e3e3e3);
      font-weight: 500;
      white-space: nowrap;
    }

    #gmd-toolbar .gmd-count {
      color: var(--gem-sys-color--on-surface-variant, #c4c7c5);
      font-size: 11px;
      white-space: nowrap;
    }

    #gmd-toolbar .gmd-btn {
      appearance: none;
      border: 1px solid var(--gem-sys-color--outline-variant, rgba(255, 255, 255, 0.18));
      background: transparent;
      color: var(--gem-sys-color--on-surface, #e3e3e3);
      border-radius: 999px;
      padding: 3px 9px;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      line-height: 1.4;
      white-space: nowrap;
      transition: background-color 120ms ease, opacity 120ms ease;
    }

    #gmd-toolbar .gmd-btn:hover:not(:disabled) {
      background: var(--lumi-sys-color-states--hover-on-surface, rgba(255, 255, 255, 0.08));
    }

    #gmd-toolbar .gmd-btn:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }

    #gmd-toolbar .gmd-btn-danger {
      border-color: var(--gem-sys-color--error, #f2b8b5);
      color: var(--gem-sys-color--error, #f2b8b5);
    }

    #gmd-toolbar .gmd-btn-danger:hover:not(:disabled) {
      background: rgba(242, 184, 181, 0.15);
    }

    #gmd-toolbar .gmd-btn-danger-solid {
      border-color: var(--gem-sys-color--error, #d93025);
      background: var(--gem-sys-color--error, #d93025);
      color: var(--gem-sys-color--on-error, #1f1f1f);
    }

    #gmd-toolbar .gmd-btn-danger-solid:hover:not(:disabled) {
      opacity: 0.9;
    }

    #gmd-toolbar .gmd-confirm-bar,
    #gmd-toolbar .gmd-progress-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding-top: 6px;
      border-top: 1px solid var(--gem-sys-color--outline-variant, rgba(255, 255, 255, 0.12));
    }

    #gmd-toolbar .gmd-status-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 11px;
      color: var(--gem-sys-color--on-surface-variant, #c4c7c5);
    }

    #gmd-toolbar .gmd-hidden {
      display: none !important;
    }

    /* Chat row layout with prepended checkbox */
    gem-nav-list-item[data-test-id="conversation"].gmd-item {
      display: flex !important;
      align-items: center !important;
    }

    gem-nav-list-item[data-test-id="conversation"].gmd-item > a.gem-nav-list-item,
    gem-nav-list-item[data-test-id="conversation"].gmd-item > a[href] {
      flex: 1 1 auto !important;
      min-width: 0 !important;
    }

    gem-nav-list-item[data-test-id="conversation"].gmd-item.gmd-selected {
      background: rgba(138, 180, 248, 0.12);
      border-radius: var(--gem-sys-shape--corner-full, 999px);
    }

    .gmd-cb-wrap {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 32px;
      flex-shrink: 0;
      cursor: pointer;
      margin-inline-start: 4px;
      z-index: 2;
    }

    .gmd-cb,
    #gmd-select-all-cb {
      width: 14px;
      height: 14px;
      margin: 0;
      cursor: pointer;
      accent-color: var(--gem-sys-color--primary, #8ab4f8);
      opacity: 0.65;
      transition: opacity 120ms ease;
    }

    .gmd-cb-wrap:hover .gmd-cb,
    gem-nav-list-item[data-test-id="conversation"]:hover .gmd-cb,
    .gmd-cb:checked,
    #gmd-select-all-cb {
      opacity: 1;
    }
  `;

  function injectStyles() {
    if (typeof GM_addStyle === 'function') {
      GM_addStyle(CSS);
    } else {
      const style = document.createElement('style');
      style.id = 'gmd-styles';
      style.textContent = CSS;
      (document.head || document.documentElement).appendChild(style);
    }
  }

  // ── Utilities ───────────────────────────────────────────────────────────────
  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function waitFor(predicate, timeoutMs, intervalMs = TIMING.pollIntervalMs) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const result = predicate();
      if (result) return result;
      await sleep(intervalMs);
    }
    return null;
  }

  function getConversationId(item) {
    const id = item.getAttribute('data-conversation-id');
    if (id) return id;
    const link = item.querySelector(SELECTORS.conversationLink);
    return link ? link.getAttribute('href') : null;
  }

  function getConversationTitle(item) {
    const titleEl = item.querySelector(SELECTORS.conversationTitle);
    if (titleEl && titleEl.textContent) return titleEl.textContent.trim();
    const link = item.querySelector(SELECTORS.conversationLink);
    if (link && link.getAttribute('aria-label')) return link.getAttribute('aria-label').trim();
    return '(untitled chat)';
  }

  function getAllConversationItems() {
    const list = document.querySelector(SELECTORS.conversationsList);
    if (!list) return [];
    return Array.from(list.querySelectorAll(SELECTORS.conversationItem));
  }

  function findConversationItemById(convId) {
    const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(convId)
      : convId.replace(/["\\]/g, '\\$&');
    const direct = document.querySelector(
      `${SELECTORS.conversationItem}[data-conversation-id="${escaped}"]`
    );
    if (direct) return direct;
    return getAllConversationItems().find((el) => getConversationId(el) === convId) || null;
  }

  function pressEscape() {
    const target = document.activeElement || document.body;
    const opts = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true };
    target.dispatchEvent(new KeyboardEvent('keydown', opts));
    target.dispatchEvent(new KeyboardEvent('keyup', opts));
  }

  // ── Toolbar UI (built strictly with DOM APIs — Trusted Types safe) ──────────
  const ui = {
    toolbar: null,
    selectAllCb: null,
    countSpan: null,
    clearBtn: null,
    deleteBtn: null,
    confirmBar: null,
    confirmText: null,
    confirmYesBtn: null,
    confirmNoBtn: null,
    progressBar: null,
    progressText: null,
    stopBtn: null,
  };

  function buildToolbar() {
    const toolbar = document.createElement('div');
    toolbar.id = 'gmd-toolbar';

    // Top row
    const topRow = document.createElement('div');
    topRow.className = 'gmd-row';

    const left = document.createElement('div');
    left.className = 'gmd-left';

    const selectAllLabel = document.createElement('label');
    selectAllLabel.className = 'gmd-select-all-label';
    selectAllLabel.title = 'Select or deselect all loaded chats';

    const selectAllCb = document.createElement('input');
    selectAllCb.type = 'checkbox';
    selectAllCb.id = 'gmd-select-all-cb';
    selectAllCb.addEventListener('change', onSelectAllChange);

    const selectAllText = document.createElement('span');
    selectAllText.textContent = 'All';

    selectAllLabel.appendChild(selectAllCb);
    selectAllLabel.appendChild(selectAllText);

    const countSpan = document.createElement('span');
    countSpan.className = 'gmd-count';
    countSpan.textContent = '0 selected';

    left.appendChild(selectAllLabel);
    left.appendChild(countSpan);

    const right = document.createElement('div');
    right.className = 'gmd-right';

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'gmd-btn gmd-hidden';
    clearBtn.textContent = 'Clear';
    clearBtn.addEventListener('click', () => {
      if (isDeleting) return;
      selectedIds.clear();
      awaitingConfirm = false;
      lastClickedId = null;
      syncAllCheckboxes();
      updateToolbarState();
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'gmd-btn gmd-btn-danger';
    deleteBtn.textContent = 'Delete';
    deleteBtn.disabled = true;
    deleteBtn.addEventListener('click', () => {
      if (isDeleting || selectedIds.size === 0) return;
      awaitingConfirm = true;
      updateToolbarState();
    });

    right.appendChild(clearBtn);
    right.appendChild(deleteBtn);

    topRow.appendChild(left);
    topRow.appendChild(right);
    toolbar.appendChild(topRow);

    // Inline confirmation bar
    const confirmBar = document.createElement('div');
    confirmBar.className = 'gmd-confirm-bar gmd-hidden';

    const confirmText = document.createElement('span');
    confirmText.className = 'gmd-status-text';

    const confirmActions = document.createElement('div');
    confirmActions.className = 'gmd-right';

    const confirmNoBtn = document.createElement('button');
    confirmNoBtn.type = 'button';
    confirmNoBtn.className = 'gmd-btn';
    confirmNoBtn.textContent = 'Cancel';
    confirmNoBtn.addEventListener('click', () => {
      awaitingConfirm = false;
      updateToolbarState();
    });

    const confirmYesBtn = document.createElement('button');
    confirmYesBtn.type = 'button';
    confirmYesBtn.className = 'gmd-btn gmd-btn-danger-solid';
    confirmYesBtn.textContent = 'Confirm';
    confirmYesBtn.addEventListener('click', () => {
      awaitingConfirm = false;
      runBulkDelete();
    });

    confirmActions.appendChild(confirmNoBtn);
    confirmActions.appendChild(confirmYesBtn);
    confirmBar.appendChild(confirmText);
    confirmBar.appendChild(confirmActions);
    toolbar.appendChild(confirmBar);

    // Progress bar
    const progressBar = document.createElement('div');
    progressBar.className = 'gmd-progress-bar gmd-hidden';

    const progressText = document.createElement('span');
    progressText.className = 'gmd-status-text';

    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.className = 'gmd-btn gmd-btn-danger';
    stopBtn.textContent = 'Stop';
    stopBtn.addEventListener('click', () => {
      cancelRequested = true;
      stopBtn.disabled = true;
      stopBtn.textContent = 'Stopping...';
    });

    progressBar.appendChild(progressText);
    progressBar.appendChild(stopBtn);
    toolbar.appendChild(progressBar);

    ui.toolbar = toolbar;
    ui.selectAllCb = selectAllCb;
    ui.countSpan = countSpan;
    ui.clearBtn = clearBtn;
    ui.deleteBtn = deleteBtn;
    ui.confirmBar = confirmBar;
    ui.confirmText = confirmText;
    ui.confirmYesBtn = confirmYesBtn;
    ui.confirmNoBtn = confirmNoBtn;
    ui.progressBar = progressBar;
    ui.progressText = progressText;
    ui.stopBtn = stopBtn;

    return toolbar;
  }

  function ensureToolbarMounted() {
    const convList = document.querySelector(SELECTORS.conversationsList);
    if (!convList || !convList.parentElement) return false;

    if (!ui.toolbar) {
      buildToolbar();
    }

    if (ui.toolbar.parentElement !== convList.parentElement) {
      convList.parentElement.insertBefore(ui.toolbar, convList);
    }
    return true;
  }

  function updateToolbarState(statusMessage = null) {
    if (!ui.toolbar) return;

    const items = getAllConversationItems();
    const visibleIds = items.map(getConversationId).filter(Boolean);
    const selectedVisibleCount = visibleIds.filter((id) => selectedIds.has(id)).length;
    const totalSelected = selectedIds.size;

    // Master checkbox state
    ui.selectAllCb.disabled = isDeleting || visibleIds.length === 0;
    if (visibleIds.length > 0 && selectedVisibleCount === visibleIds.length) {
      ui.selectAllCb.checked = true;
      ui.selectAllCb.indeterminate = false;
    } else if (selectedVisibleCount > 0) {
      ui.selectAllCb.checked = false;
      ui.selectAllCb.indeterminate = true;
    } else {
      ui.selectAllCb.checked = false;
      ui.selectAllCb.indeterminate = false;
    }

    ui.countSpan.textContent = `${totalSelected} selected`;
    ui.clearBtn.classList.toggle('gmd-hidden', totalSelected === 0 || isDeleting);
    ui.deleteBtn.disabled = isDeleting || totalSelected === 0;
    ui.deleteBtn.textContent = totalSelected > 0 ? `Delete (${totalSelected})` : 'Delete';

    // Confirm bar
    if (awaitingConfirm && !isDeleting && totalSelected > 0) {
      ui.confirmText.textContent = `Delete ${totalSelected} chat${totalSelected === 1 ? '' : 's'}?`;
      ui.confirmBar.classList.remove('gmd-hidden');
    } else {
      ui.confirmBar.classList.add('gmd-hidden');
    }

    // Progress bar
    if (isDeleting) {
      ui.progressBar.classList.remove('gmd-hidden');
      if (statusMessage !== null) {
        ui.progressText.textContent = statusMessage;
      }
      ui.stopBtn.classList.remove('gmd-hidden');
    } else if (statusMessage !== null) {
      ui.progressBar.classList.remove('gmd-hidden');
      ui.progressText.textContent = statusMessage;
      ui.stopBtn.classList.add('gmd-hidden');
    } else {
      ui.progressBar.classList.add('gmd-hidden');
    }
  }

  function onSelectAllChange() {
    if (isDeleting) return;
    const items = getAllConversationItems();
    const shouldSelect = ui.selectAllCb.checked;
    for (const item of items) {
      const id = getConversationId(item);
      if (!id) continue;
      if (shouldSelect) {
        selectedIds.add(id);
      } else {
        selectedIds.delete(id);
      }
    }
    awaitingConfirm = false;
    syncAllCheckboxes();
    updateToolbarState();
  }

  // ── Per-Chat Checkbox Injection ─────────────────────────────────────────────
  function enhanceConversationItem(item) {
    const convId = getConversationId(item);
    if (!convId) return;

    item.classList.add('gmd-item');

    let wrap = item.querySelector(':scope > .gmd-cb-wrap');
    let cb = wrap ? wrap.querySelector('.gmd-cb') : null;

    if (!wrap) {
      wrap = document.createElement('label');
      wrap.className = 'gmd-cb-wrap';
      wrap.title = 'Select chat for bulk delete';

      cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'gmd-cb';

      // Prevent clicks on the checkbox wrapper from triggering Gemini link navigation
      const stopNav = (e) => {
        e.stopPropagation();
      };
      wrap.addEventListener('pointerdown', stopNav);
      wrap.addEventListener('mousedown', stopNav);
      wrap.addEventListener('click', stopNav);

      cb.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isDeleting) {
          e.preventDefault();
          return;
        }

        const currentId = getConversationId(item);
        if (!currentId) return;
        const checked = cb.checked;

        // Shift+Click range selection
        if (e.shiftKey && lastClickedId && lastClickedId !== currentId) {
          const items = getAllConversationItems();
          const ids = items.map(getConversationId);
          const startIdx = ids.indexOf(lastClickedId);
          const endIdx = ids.indexOf(currentId);
          if (startIdx !== -1 && endIdx !== -1) {
            const [lo, hi] = startIdx < endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
            for (let i = lo; i <= hi; i++) {
              if (!ids[i]) continue;
              if (checked) selectedIds.add(ids[i]);
              else selectedIds.delete(ids[i]);
            }
          }
        } else {
          if (checked) selectedIds.add(currentId);
          else selectedIds.delete(currentId);
        }

        lastClickedId = currentId;
        awaitingConfirm = false;
        syncAllCheckboxes();
        updateToolbarState();
      });

      wrap.appendChild(cb);
      item.insertBefore(wrap, item.firstChild);
    }

    const isSelected = selectedIds.has(convId);
    cb.checked = isSelected;
    cb.disabled = isDeleting;
    item.classList.toggle('gmd-selected', isSelected);
  }

  function syncAllCheckboxes() {
    const items = getAllConversationItems();
    for (const item of items) {
      enhanceConversationItem(item);
    }
  }

  // ── UI-Driven Native Delete Flow ────────────────────────────────────────────
  function findConfirmDeleteButton(dialog) {
    const actions = dialog.querySelector('mat-dialog-actions') || dialog;
    // Prefer Gemini's focused primary confirm button if its label is "Delete"
    const focusInitialBtn = actions.querySelector('gem-button[cdkfocusinitial] button');
    if (focusInitialBtn && focusInitialBtn.textContent.trim().toLowerCase() === 'delete') {
      return focusInitialBtn;
    }
    // Fallback: match any button inside mat-dialog-actions with exact text "Delete"
    const buttons = Array.from(actions.querySelectorAll('button'));
    return (
      buttons.find((b) => b.textContent.trim().toLowerCase() === 'delete') ||
      actions.querySelector('button[data-test-id="confirm-button"]') ||
      null
    );
  }

  function findDeleteDialog() {
    const dialogs = Array.from(document.querySelectorAll(SELECTORS.dialogContainer));
    for (const dialog of dialogs) {
      const aria = (dialog.getAttribute('aria-label') || '').toLowerCase();
      const titleEl = dialog.querySelector('h2, [mat-dialog-title]');
      const title = titleEl ? titleEl.textContent.trim().toLowerCase() : '';
      if (aria.includes('delete') || title.includes('delete')) {
        return dialog;
      }
    }
    return null;
  }

  async function revealActionsButton(item) {
    item.scrollIntoView({ block: 'center', behavior: 'instant' });
    const link = item.querySelector(SELECTORS.conversationLink);

    // Focus mounts [data-test-id="actions-menu-button"] reliably without real cursor hover;
    // also dispatch mouse/pointer enter events as a belt-and-suspenders fallback.
    if (link && typeof link.focus === 'function') {
      link.focus({ preventScroll: true });
    }
    const hoverTargets = [item, link].filter(Boolean);
    for (const target of hoverTargets) {
      target.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false }));
      target.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
      target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    }

    return waitFor(
      () => {
        const btn = item.querySelector(SELECTORS.actionsMenuButton);
        return btn && !btn.disabled ? btn : null;
      },
      TIMING.mountActionsTimeoutMs
    );
  }

  async function deleteSingleConversation(convId) {
    const item = findConversationItemById(convId);
    if (!item) {
      return { ok: true, skipped: true, reason: 'Already removed from sidebar' };
    }

    const title = getConversationTitle(item);

    // Dismiss any stray menu before starting
    if (document.querySelector(SELECTORS.menuPanel)) {
      pressEscape();
      await waitFor(() => !document.querySelector(SELECTORS.menuPanel), 1500);
    }

    // 1. Reveal & click the per-chat "..." options button
    const actionsBtn = await revealActionsButton(item);
    if (!actionsBtn) {
      return { ok: false, reason: `Could not find options button for "${title}"` };
    }
    actionsBtn.click();

    // 2. Wait for the menu & click "Delete"
    const deleteMenuItem = await waitFor(() => {
      const btn = document.querySelector(SELECTORS.deleteMenuItem);
      return btn && btn.offsetParent !== null ? btn : null;
    }, TIMING.menuOpenTimeoutMs);

    if (!deleteMenuItem) {
      pressEscape();
      return { ok: false, reason: `Delete menu item did not appear for "${title}"` };
    }
    deleteMenuItem.click();

    // 3. Wait for the confirmation dialog & click "Delete"
    const dialog = await waitFor(findDeleteDialog, TIMING.dialogOpenTimeoutMs);
    if (!dialog) {
      pressEscape();
      return { ok: false, reason: `Delete confirmation dialog did not open for "${title}"` };
    }

    const confirmBtn = await waitFor(
      () => findConfirmDeleteButton(dialog),
      2000
    );
    if (!confirmBtn) {
      pressEscape();
      return { ok: false, reason: `Confirm Delete button not found for "${title}"` };
    }
    confirmBtn.click();

    // 4. Wait for dialog to close AND conversation item to disappear from DOM
    const deleted = await waitFor(() => {
      const dialogStillOpen = Boolean(findDeleteDialog());
      const itemStillPresent = Boolean(findConversationItemById(convId));
      return !dialogStillOpen && !itemStillPresent;
    }, TIMING.deleteCompleteTimeoutMs);

    if (!deleted) {
      pressEscape();
      return { ok: false, reason: `Timed out waiting for "${title}" to be removed` };
    }

    return { ok: true };
  }

  async function runBulkDelete() {
    if (isDeleting || selectedIds.size === 0) return;

    // Delete in visual top-to-bottom order of currently visible chats (plus any off-list IDs)
    const visibleOrder = getAllConversationItems().map(getConversationId).filter(Boolean);
    const queue = [
      ...visibleOrder.filter((id) => selectedIds.has(id)),
      ...Array.from(selectedIds).filter((id) => !visibleOrder.includes(id)),
    ];

    isDeleting = true;
    cancelRequested = false;
    ui.stopBtn.disabled = false;
    ui.stopBtn.textContent = 'Stop';
    syncAllCheckboxes();

    let deletedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < queue.length; i++) {
      if (cancelRequested) break;

      const convId = queue[i];
      const item = findConversationItemById(convId);
      const label = item ? getConversationTitle(item) : convId;
      updateToolbarState(`Deleting ${i + 1} / ${queue.length}: ${label}`);

      try {
        const res = await deleteSingleConversation(convId);
        if (res.ok) {
          selectedIds.delete(convId);
          deletedCount++;
        } else {
          failedCount++;
          console.warn('[Gemini Multi-Delete]', res.reason);
        }
      } catch (err) {
        failedCount++;
        console.error('[Gemini Multi-Delete] Error deleting chat:', convId, err);
        pressEscape();
      }

      syncAllCheckboxes();

      if (!cancelRequested && i < queue.length - 1) {
        await sleep(TIMING.betweenItemsDelayMs);
      }
    }

    const wasCancelled = cancelRequested;
    isDeleting = false;
    cancelRequested = false;
    syncAllCheckboxes();

    let summary = `Deleted ${deletedCount} chat${deletedCount === 1 ? '' : 's'}`;
    if (failedCount > 0) summary += `, ${failedCount} failed`;
    if (wasCancelled) summary += ' (stopped)';

    updateToolbarState(summary);

    // Clear summary banner after a few seconds if idle
    setTimeout(() => {
      if (!isDeleting && !awaitingConfirm) {
        updateToolbarState(null);
      }
    }, 5000);
  }

  // ── Observer & Bootstrap ────────────────────────────────────────────────────
  let refreshScheduled = false;

  function scheduleRefresh() {
    if (refreshScheduled) return;
    refreshScheduled = true;
    requestAnimationFrame(() => {
      refreshScheduled = false;
      if (ensureToolbarMounted()) {
        syncAllCheckboxes();
        if (!isDeleting) {
          updateToolbarState();
        }
      }
    });
  }

  function init() {
    injectStyles();
    scheduleRefresh();

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'childList' && (m.addedNodes.length > 0 || m.removedNodes.length > 0)) {
          // Ignore mutations purely inside our own toolbar
          if (ui.toolbar && ui.toolbar.contains(m.target)) continue;
          scheduleRefresh();
          break;
        }
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
