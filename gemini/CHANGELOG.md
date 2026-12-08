# Gemini Multi-Select & Bulk Delete — Version History & Changelog

Script: [`gemini_multi_delete.user.js`](./gemini_multi_delete.user.js)

---

## Version History

### v1.0.0 — Initial Release (2026-12-07)
- **Added**: Per-chat checkboxes prepended to every sidebar conversation item (`gem-nav-list-item[data-test-id="conversation"]`) with click/pointer event isolation so checking a box never navigates to the chat.
- **Added**: Sticky multi-select toolbar mounted above `conversations-list[data-test-id="all-conversations"]` featuring:
  - Master **All** checkbox with indeterminate state tracking.
  - Selected counter, **Clear** button, and **Delete (N)** trigger.
  - Inline **Confirm / Cancel** bar before starting bulk deletion.
  - Live progress status (`Deleting i / N: <title>`) and a **Stop** button to cancel remaining deletions cleanly.
- **Added**: **Shift+Click** range selection across currently loaded sidebar chats, backed by a `Set` keyed by `data-conversation-id`.
- **Added**: UI-driven sequential deletion engine that drives Gemini's native delete flow:
  - Focuses the chat link (and dispatches hover events) to mount `[data-test-id="actions-menu-button"] button` without real cursor movement.
  - Opens the options menu and clicks `button[data-test-id="delete-button"]`.
  - Waits for `mat-dialog-container[role="dialog"]` ("Delete chat?") and clicks the **Delete** confirmation button inside `mat-dialog-actions`.
  - Waits for both the dialog dismissal and DOM removal of the conversation row, plus a `450ms` settle delay between items.
  - Recovers gracefully on per-item timeouts by pressing `Escape`, logging a warning, and continuing with the queue.
- **Added**: `MutationObserver` + `requestAnimationFrame` refresh loop to handle SPA navigation, sidebar re-renders, and lazy-loaded chats.
- **Technical**: Built strictly with DOM APIs (no `innerHTML`) for Google Trusted Types CSP compliance, and styled with Gemini's `--gem-sys-color--*` CSS variables for automatic dark/light theme support.
