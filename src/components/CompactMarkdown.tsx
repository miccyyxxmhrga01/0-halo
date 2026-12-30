import { memo } from 'react';
import { parseMarkdownBlocks } from '../lib/markdownBlocks';

// React text nodes only. Provider output must never become executable markup.
export function InlineText({ text, summary = false }: { text: string; summary?: boolean }) {
  // A shortened handoff can end mid-span. Keep fragments readable without
  // modifying stored text or interpreting literal operators inside code.
  const clipped = summary && text.endsWith('…');
  const spans = /(`[^`\n]+`|\*\*(?=\S)[^*\n]+\*\*|(?<!\*)\*(?!\s|\*)[^*\n]+(?<!\s)\*(?!\*))/g;
  return <>{text.split(spans).map((part, i, parts) => {
    if (i % 2 === 0) {
      return clipped && i === parts.length - 1
        ? part.replace(/(^|\s)(?:\*\*?|\x60{1,3})(?=\S)[^*\x60\n]*…$/, tail => tail.replace(/\*\*?|\x60{1,3}/, ''))
        : part;
    }
    if (part.startsWith('`')) {
      return <code key={i} className="rounded px-1 py-px font-mono text-[0.94em]"
        style={{ background: 'var(--halo-chip-bg)', color: 'var(--halo-text-strong)' }}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('**')) {
      return <strong key={i} className="font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
        <InlineText text={part.slice(2, -2)} />
      </strong>;
    }
    return <em key={i}><InlineText text={part.slice(1, -1)} /></em>;
  })}</>;
}

export const CompactMarkdown = memo(function CompactMarkdown({ text }: { text: string }) {
  return <div className="min-w-0 space-y-1.5 text-[13.5px] leading-[1.55] [overflow-wrap:anywhere]">
    {parseMarkdownBlocks(text, true).map((block, i) => {
      if (block.type === 'code') return (
        <pre key={i} className="nowheel m-0 max-w-full overflow-x-auto rounded-lg border px-2.5 py-2 font-mono text-[12.5px] leading-relaxed"
          style={{ background: 'var(--halo-input)', borderColor: 'var(--halo-border)', color: 'var(--halo-text-strong)' }}>
          <code>{block.code}</code>
        </pre>
      );
      // MediaImage is already handled by the enclosing message segment.
      if (block.type === 'image') return null;
      const content = <InlineText text={block.text} />;
      if (block.type === 'heading') return <div key={i} className="font-semibold" style={{color:'var(--halo-text-strong)'}}>{content}</div>;
      if (block.type === 'bullet') return <div key={i} className="flex gap-2"><span aria-hidden>•</span><div className="min-w-0">{content}</div></div>;
      return <p key={i} className="m-0">{content}</p>;
    })}
  </div>;
});
