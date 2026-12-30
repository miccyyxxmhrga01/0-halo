import { extractImageSources, normalizeImageKey } from './orchestratorUtils';

export type MarkdownBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'bullet'; text: string }
  | { type: 'code'; lang: string; code: string }
  | { type: 'image'; alt: string; src: string }
  | { type: 'paragraph'; text: string };

export function parseMarkdownBlocks(markdown: string, preserveEmphasis = false): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  const format = (value: string) => preserveEmphasis ? value : value.replace(/\*\*/g, '');
  if (!markdown.trim()) return blocks;

  const seenImages = new Set<string>();
  const pushImageUnique = (alt: string, src: string) => {
    const key = normalizeImageKey(src);
    if (seenImages.has(key)) return;
    seenImages.add(key);
    blocks.push({ type: 'image', alt, src });
  };
  const appendInlineImages = (text: string) => {
    const found = extractImageSources(text);
    for (const img of found) {
      pushImageUnique(img.alt, img.src);
    }
  };

  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    const fenceMatch = line.match(/^```([a-zA-Z0-9_-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].match(/^```\s*$/)) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // consume closing fence
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    // Standalone markdown image line
    const imageMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\n]+)\)$/);
    if (imageMatch) {
      const [extracted] = extractImageSources(trimmed);
      if (extracted) {
        pushImageUnique(extracted.alt, extracted.src);
      } else {
        pushImageUnique(imageMatch[1].trim(), imageMatch[2].trim());
      }
      i += 1;
      continue;
    }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: format(headingMatch[2]),
      });
      i += 1;
      continue;
    }

    // Bullet item
    const bulletMatch = trimmed.match(/^[-*]\s+(.+)$/);
    if (bulletMatch) {
      const rawText = bulletMatch[1];
      blocks.push({
        type: 'bullet',
        text: format(rawText),
      });
      appendInlineImages(rawText);
      i += 1;
      continue;
    }

    // Paragraph (join consecutive plain lines)
    const paraLines: string[] = [trimmed];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].match(/^```/) &&
      !lines[i].trim().match(/^!\[([^\]]*)\]\(([^)\n]+)\)$/) &&
      !lines[i].trim().match(/^#{1,3}\s+/) &&
      !lines[i].trim().match(/^[-*]\s+/)
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    const rawPara = paraLines.join('\n');
    blocks.push({
      type: 'paragraph',
      text: format(paraLines.join(' ')),
    });
    appendInlineImages(rawPara);
  }

  return blocks;
}
