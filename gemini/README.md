# Gemini Multi-Select & Bulk Delete

A Violentmonkey userscript for [Google Gemini](https://gemini.google.com/app) that adds checkboxes to the chat history sidebar so you can multi-select and bulk-delete conversations safely using Gemini's native UI deletion flow.

- **Script:** [`gemini_multi_delete.user.js`](./gemini_multi_delete.user.js)
- **Requirements & Design Notes:** [`requirements.md`](./requirements.md)
- **Version History:** [`CHANGELOG.md`](./CHANGELOG.md)

---

## Features

- **Per-Chat Checkboxes:** Injects a checkbox beside every conversation row in the sidebar without interfering with normal click-to-open navigation.
- **Sticky Multi-Select Toolbar:** Adds a compact toolbar above the conversation list with:
  - **All** master checkbox (supports checked, unchecked, and indeterminate states for all currently loaded chats)
  - Live **selected count** (`N selected`)
  - **Clear** button to reset the selection
  - **Delete (N)** button with an inline **Confirm / Cancel** bar before starting
- **Shift+Click Range Selection:** Click one chat checkbox, then Shift+Click another to select or deselect the entire contiguous range between them.
- **Safe UI-Driven Sequential Deletion:** Drives Gemini's own native **Menu (`...`) → Delete → Confirm** flow one chat at a time instead of replaying raw `batchexecute` RPCs, ensuring Gemini's frontend fires every required backend request with valid session tokens and avoids orphaned records.
- **Live Progress & Stop Control:** Shows `Deleting i / N: <chat title>` during batch deletion and provides a **Stop** button to cleanly halt remaining deletions after the current chat finishes.
- **Dynamic SPA & Lazy-Load Support:** Uses a `MutationObserver` to automatically attach checkboxes and preserve selections as chats load, scroll, or update during SPA navigation.
- **Trusted Types & Theme Safe:**
  - Built purely with DOM APIs (`document.createElement` / `textContent`, zero `innerHTML`) so it complies with Google's Trusted Types CSP.
  - Styled using Gemini's CSS custom properties (`--gem-sys-color--*`) so it adapts automatically to both light and dark themes.

---

## Installation (Violentmonkey)

1. Install the [Violentmonkey](https://violentmonkey.github.io/) extension in Brave (or another Chromium/Firefox browser).
2. Open the Violentmonkey dashboard and click **+** (**New**).
3. Replace the template with the contents of [`gemini_multi_delete.user.js`](./gemini_multi_delete.user.js) and save (`Cmd+S` / `Ctrl+S`).
4. Open or refresh `https://gemini.google.com/app`.

---

## Usage

1. Expand the Gemini sidebar so your chat history is visible.
2. Select chats individually, use **Shift+Click** for a range, or toggle **All** in the toolbar to select all currently loaded chats.
3. Click **Delete (N)** in the toolbar, then click **Confirm** in the inline confirmation bar.
4. Watch the progress indicator as each chat is deleted sequentially. Click **Stop** at any time to cancel the remaining queue.

---

## How Deletion Works Under the Hood

For each selected conversation (`data-conversation-id`), the script performs the same sequence a user would:

1. Scrolls the chat row into view and focuses its link (plus dispatches `pointerenter`/`mouseenter`/`mouseover`) so Gemini mounts the per-chat options button (`[data-test-id="actions-menu-button"] button`).
2. Clicks the options button and waits for the delete menu item (`button[data-test-id="delete-button"]`).
3. Clicks **Delete** and waits for the confirmation dialog (`mat-dialog-container[role="dialog"]`).
4. Clicks the **Delete** button inside `mat-dialog-actions`.
5. Waits for both the dialog to close and the conversation row to disappear from the DOM, followed by a brief settle delay (`450ms`) before continuing to the next chat.
