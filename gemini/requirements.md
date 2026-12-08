# Gemini Multi-Select & Bulk Delete (Violentmonkey Script) — Requirements & Considerations

## Goal
Create a Violentmonkey userscript for [Gemini](https://gemini.google.com/app) that adds checkboxes to chats in the sidebar so the user can multi-select and bulk-delete conversations.

## Background & Technical Considerations
- **Complex network traffic:** Deleting a chat in Gemini triggers multiple requests in the browser Network tab, making it hard to be certain which request(s) handle deletion.
- **Multi-record consistency & safety:** Deleting a chat may require multiple backend requests to remove the chat from different records/locations. Replaying an incomplete set of raw requests could:
  - Leave remnants of the chat in other backend locations, or
  - Trigger backend anomalies/alerts.
- **Fragility of raw RPC replay:** Gemini uses Google's `batchexecute` RPC endpoints with dynamic session tokens (`at`, `f.sid`, `bl`) and obfuscated RPC IDs that can change without notice.

## Chosen Approach: UI-Driven Bulk Deletion
- Instead of reverse-engineering and replaying raw network requests, the script will **programmatically drive Gemini's native UI deletion flow** for each selected chat (e.g., open chat options menu → click **Delete** → click **Delete** in the confirmation dialog).
- **Why this approach:**
  - Gemini's own frontend fires every required network request in the right order with valid tokens.
  - Minimizes risk of orphaned records, desynced UI state, or backend alerts.
  - Easier to maintain if Google rotates RPC IDs or payload schemas.

## Functional Requirements
1. **Target Site & Manager**
   - Runs via **Violentmonkey** (used in Brave / Chromium browsers).
   - Matches `https://gemini.google.com/*` (including `/app` and individual chat URLs).
2. **Multi-Select UI in Sidebar**
   - Add a checkbox to each chat item in the Gemini conversation history sidebar.
   - Dynamically attach checkboxes as chats load, scroll, or update via SPA navigation (`MutationObserver`).
   - Support **Select All** (visible/loaded chats), **Clear Selection**, and **Shift+Click** range selection.
   - Show a compact action bar / controls when chats are selected (selected count, **Delete Selected**, **Clear**).
3. **Safe Sequential Bulk Deletion**
   - Prompt for a single user confirmation before starting the batch delete (showing how many chats will be deleted).
   - Process selected chats **one by one** through Gemini's native delete menu and confirmation modal.
   - Wait for each deletion step (menu open, delete button click, confirm dialog click, and chat removal/settlement) before moving to the next chat.
   - Display live progress (e.g., `Deleting 2 / 5...`) and provide a **Stop / Cancel** button to halt remaining deletions cleanly.
   - Handle edge cases gracefully (pinned chats, currently open chat, collapsed sidebar, missing menu button, timeouts).
4. **Non-Intrusive Styling**
   - Match Gemini's light/dark theme cleanly without breaking native hover states, click-to-open navigation, or layout.
