/** Only links observed in a successful search result and cited by a text block can reach the source list. */
export interface WebSource { title: string; url: string }
export function publicLink(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return;
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' && url.hostname.includes('.') && !url.username && !url.password) return url.href;
  } catch { /* malformed or relative link */ }
}
interface Citation { type?: string; url?: string }
interface Result extends Citation { title?: string }
export interface SearchBlock {
  type: string;
  content?: Result[] | { type: string };
  text?: string;
  citations?: Citation[];
}
export function citedResearch(blocks: SearchBlock[]) {
  const found = new Map<string, WebSource>();
  for (const b of blocks) {
    if (b.type !== 'web_search_tool_result' || !Array.isArray(b.content)) continue;
    for (const item of b.content) {
      const url = item.type === 'web_search_result' && publicLink(item.url);
      if (url) found.set(url, { title: item.title?.trim().slice(0, 180) || new URL(url).hostname, url });
    }
  }
  const sources = new Map<string, WebSource>();
  const paragraphs: string[] = [];
  for (const b of blocks) {
    if (b.type !== 'text' || !b.text?.trim()) continue;
    const refs = (b.citations ?? []).flatMap((c) => {
      const url = c.type === 'web_search_result_location' && publicLink(c.url);
      const ref = url && found.get(url);
      return ref ? [ref] : [];
    });
    if (!refs.length) continue;
    refs.forEach((s) => sources.set(s.url, s));
    paragraphs.push(b.text.trim());
  }
  return paragraphs.length ? { say: paragraphs.join('\n\n'), sources: [...sources.values()] } : undefined;
}

/** The tool gets a short public topic. Contact details, links and personal descriptions have no place in a search. */
export function publicTopic(value: unknown, privateName?: string): string | undefined {
  if (typeof value !== 'string') return;
  const topic = value.trim();
  if (topic.length < 3 || topic.length > 180 || /[@<>:/\\\n\r]|\d{6}|\b(?:my|mine|jeg|min|mit|patient|address|adresse|email|diagnosed|diagnosticeret)\b/iu.test(topic)) return;
  const words = new Set(topic.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  if (privateName?.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).some((part) => part.length > 1 && words.has(part))) return;
  return topic;
}
