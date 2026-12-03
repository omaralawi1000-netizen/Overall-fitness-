/** A personal conversation file contains display text only. It never becomes a source of prompts or app commands. */
export interface ArchivedMessage { id: string; at: number; speaker: 'person' | 'coach'; text: string }
export interface ChatArchive { format: 'aven-coach-conversation'; version: 1; scope: string; messages: ArchivedMessage[] }

export async function archiveScope(version = ''): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(version));
  return [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, '0')).join('');
}

export const archiveText = (text: string) => text.replace(/\bsk-(?:ant-|proj-)?[\w-]{12,}/gu, '[key removed]');

export function parseArchive(input: string): ChatArchive | undefined {
  if (input.length > 1024 * 1024) return;
  let value: unknown;
  try { value = JSON.parse(input); } catch { return; }
  if (!value || typeof value !== 'object') return;
  const file = value as Partial<ChatArchive>;
  if (file.format !== 'aven-coach-conversation' || file.version !== 1 || typeof file.scope !== 'string' || !/^[a-f0-9]{64}$/u.test(file.scope) ||
      !Array.isArray(file.messages) || file.messages.length > 80) return;
  const messages: ArchivedMessage[] = [];
  for (const row of file.messages) {
    if (!row || typeof row.id !== 'string' || !/^[\w.:-]{1,160}$/u.test(row.id) || !Number.isSafeInteger(row.at) ||
        row.at < 0 || row.at > 8640000000000000 || !['person', 'coach'].includes(row.speaker) || typeof row.text !== 'string' || !row.text) return;
    messages.push({ id: row.id, at: row.at, speaker: row.speaker, text: archiveText(row.text) });
  }
  return { format: file.format, version: 1, scope: file.scope, messages };
}

export function mergeArchive(current: ArchivedMessage[], incoming: ArchivedMessage[]): ArchivedMessage[] {
  const byId = new Map([...incoming, ...current].map(row => [row.id, row]));
  return [...byId.values()].sort((a, b) => a.at - b.at).slice(-80);
}
