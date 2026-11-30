// Offline drafts: when there is no internet, a commitment is kept on the phone
// and sent automatically when the connection comes back. Each draft carries a
// clientDraftId so the server never saves it twice.
import { api } from '../api.js';

const KEY = 'bolproof_drafts';

export function listDrafts() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}

function save(drafts) {
  localStorage.setItem(KEY, JSON.stringify(drafts));
  window.dispatchEvent(new Event('bolproof:drafts'));
}

export function addDraft(payload) {
  const draft = { ...payload, clientDraftId: payload.clientDraftId || `d_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, savedAt: new Date().toISOString() };
  save([...listDrafts(), draft]);
  return draft;
}

export function removeDraft(id) {
  save(listDrafts().filter((d) => d.clientDraftId !== id));
}

export async function syncDrafts() {
  const drafts = listDrafts();
  let synced = 0;
  for (const d of drafts) {
    try {
      const { savedAt, ...body } = d;
      await api('/commitments', { method: 'POST', body });
      removeDraft(d.clientDraftId);
      synced++;
    } catch (e) {
      if (e.offline) break; // still offline, try later
      // Server rejected it (e.g. missing field): keep it so the worker can fix it.
    }
  }
  return synced;
}
