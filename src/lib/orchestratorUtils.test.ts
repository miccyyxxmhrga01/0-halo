import { describe, expect, it } from 'vitest';
import { parseMarkdownBlocks } from './markdownBlocks';
import {
  buildConversationHistoryBlock,
  buildLeadSynthesisPrompt,
  buildSynthesisFallbackAnswer,
  extractImageSources,
  extractPreviewHtml,
  extractUrls,
  formatAionContextBlock,
  parseDelegations,
  parseMessageSegments,
  sanitizeFinalAnswer,
  summarizeText,
} from './orchestratorUtils';
import type { CardMessage } from '../types/halo';

describe('orchestratorUtils', () => {
  it('extracts fenced HTML preview blocks', () => {
    const md = 'Here you go:\n```html\n<!doctype html><html><body>Hi</body></html>\n```';
    expect(extractPreviewHtml(md)).toBe('<!doctype html><html><body>Hi</body></html>');
  });

  it('wraps SVG fences into centered preview HTML', () => {
    const md = '```svg\n<svg width="10" height="10"></svg>\n```';
    const out = extractPreviewHtml(md);
    expect(out).toContain('<!doctype html>');
    expect(out).toContain('<svg width="10" height="10"></svg>');
  });

  it('extracts raw doctype HTML without fences', () => {
    const md = 'Answer:\n<!DOCTYPE html><html><body>Raw</body></html>';
    expect(extractPreviewHtml(md)).toBe('<!DOCTYPE html><html><body>Raw</body></html>');
  });

  it('returns empty string for plain text answers', () => {
    expect(extractPreviewHtml('Just a normal explanation.')).toBe('');
  });

  it('parses delegate tags cleanly', () => {
    const reply =
      'Plan ready.\n<delegate to="Codex">Build the API</delegate>\n<delegate to="gemini">Design the button</delegate>';
    expect(parseDelegations(reply)).toEqual([
      { to: 'codex', prompt: 'Build the API' },
      { to: 'gemini', prompt: 'Design the button' },
    ]);
  });

  it('formats Aion context block safely as reference data', () => {
    const block = formatAionContextBlock([
      { title: 'O-halo setup', path: 'Sessions/o-halo.md', excerpt: 'Use Tauri v2 with Rust.' },
    ]);
    expect(block).toContain('reference data only');
    expect(block).toContain('O-halo setup (Sessions/o-halo.md): Use Tauri v2 with Rust.');
    expect(formatAionContextBlock([])).toBe('');
  });

  it('summarizes long text with ellipsis', () => {
    expect(summarizeText('hello   world', 20)).toBe('hello world');
    expect(summarizeText('a'.repeat(50), 10)).toBe(`${'a'.repeat(10)}…`);
  });

  it('builds conversation history block filtering errors and respecting maxMessages and length cap', () => {
    expect(buildConversationHistoryBlock([])).toBe('');

    const onlyErrors: CardMessage[] = [
      { id: '1', role: 'error', text: 'boom', timestamp: '10:00' },
      { id: '2', role: 'system', text: 'sys', timestamp: '10:01' },
      { id: '3', role: 'user', text: '   ', timestamp: '10:02' },
    ];
    expect(buildConversationHistoryBlock(onlyErrors)).toBe('');

    const longText = 'x'.repeat(1300);
    const msgs: CardMessage[] = [
      { id: 'm1', role: 'user', text: 'first', timestamp: '10:00' },
      { id: 'm2', role: 'assistant', text: 'second', timestamp: '10:01' },
      { id: 'm3', role: 'error', text: 'ignored error', timestamp: '10:02' },
      { id: 'm4', role: 'user', text: 'third', timestamp: '10:03' },
      { id: 'm5', role: 'assistant', text: longText, timestamp: '10:04' },
    ];
    const block = buildConversationHistoryBlock(msgs, 2);
    expect(block).toContain('[Recent conversation in this window]');
    expect(block).not.toContain('first');
    expect(block).not.toContain('second');
    expect(block).not.toContain('ignored error');
    expect(block).toContain('User: third');
    expect(block).toContain(`Assistant: ${'x'.repeat(1200)}…`);
  });

  it('extracts unique http/https and localhost URLs stripping trailing punctuation', () => {
    const text = [
      'Visit https://example.com/docs, or http://localhost:5173/app).',
      'Also check `http://127.0.0.1:8080/health`!',
      'Duplicate: https://example.com/docs;',
      'Quote: "https://sub.domain.org/test?a=1&b=2".',
    ].join(' ');
    expect(extractUrls(text)).toEqual([
      'https://example.com/docs',
      'http://localhost:5173/app',
      'http://127.0.0.1:8080/health',
      'https://sub.domain.org/test?a=1&b=2',
    ]);
  });

  it('extracts markdown images and local image paths while ignoring plain .txt and bare web URLs', () => {
    const text = [
      '![Hero](https://cdn.example.com/hero.png)',
      'Saved screenshot to `C:\\Users\\demo\\My Shots\\shot 1.png`.',
      'Also file:///C:/Users/demo/preview.webp and /tmp/render.jpg.',
      'Duplicate path: C:/Users/demo/My Shots/shot 1.png',
      'Ignore C:\\Users\\demo\\notes.txt and https://example.com/not-markdown.png',
    ].join('\n');

    const extracted = extractImageSources(text);
    expect(extracted).toEqual([
      { alt: 'Hero', src: 'https://cdn.example.com/hero.png' },
      { alt: 'shot 1.png', src: 'C:\\Users\\demo\\My Shots\\shot 1.png' },
      { alt: 'preview.webp', src: 'file:///C:/Users/demo/preview.webp' },
      { alt: 'render.jpg', src: '/tmp/render.jpg' },
    ]);
  });

  it('deduplicates Windows image paths regardless of slash direction and case', () => {
    const text = [
      '`C:\\Temp\\Shot.PNG`',
      '`c:/temp/shot.png`',
    ].join('\n');
    expect(extractImageSources(text)).toHaveLength(1);
  });
});

describe('parseMarkdownBlocks', () => {
  it('parses headings, paragraphs, bullets, and fenced code blocks', () => {
    const md = [
      '## Plan',
      'Build the app cleanly.',
      '- Step one',
      '- Step two',
      '```ts',
      'const ok = true;',
      '```',
    ].join('\n');

    expect(parseMarkdownBlocks(md)).toEqual([
      { type: 'heading', level: 2, text: 'Plan' },
      { type: 'paragraph', text: 'Build the app cleanly.' },
      { type: 'bullet', text: 'Step one' },
      { type: 'bullet', text: 'Step two' },
      { type: 'code', lang: 'ts', code: 'const ok = true;' },
    ]);
  });

  it('parses standalone markdown images and inline image paths deduplicated across blocks', () => {
    const md = [
      '![Banner](https://example.com/banner.png)',
      'Created `C:\\Users\\demo\\out.webp` for review.',
      '- Duplicate `c:/users/demo/out.webp`',
      '- New `/tmp/chart.svg`',
    ].join('\n');

    expect(parseMarkdownBlocks(md)).toEqual([
      { type: 'image', alt: 'Banner', src: 'https://example.com/banner.png' },
      { type: 'paragraph', text: 'Created `C:\\Users\\demo\\out.webp` for review.' },
      { type: 'image', alt: 'out.webp', src: 'C:\\Users\\demo\\out.webp' },
      { type: 'bullet', text: 'Duplicate `c:/users/demo/out.webp`' },
      { type: 'bullet', text: 'New `/tmp/chart.svg`' },
      { type: 'image', alt: 'chart.svg', src: '/tmp/chart.svg' },
    ]);
  });
});

describe('parseMessageSegments', () => {
  it('renders standalone Markdown local PNG with no raw text segment', () => {
    const text = '![Preview](C:\\Users\\demo\\shot.png)';
    expect(parseMessageSegments(text)).toEqual([
      { type: 'image', alt: 'Preview', src: 'C:\\Users\\demo\\shot.png' },
    ]);
  });

  it('strips Markdown image syntax when mixed with text before and after', () => {
    const text = 'Here is the capture:\n![Shot](C:\\Users\\demo\\shot.png)\nLooks clean.';
    expect(parseMessageSegments(text)).toEqual([
      { type: 'text', text: 'Here is the capture:' },
      { type: 'image', alt: 'Shot', src: 'C:\\Users\\demo\\shot.png' },
      { type: 'text', text: 'Looks clean.' },
    ]);
  });

  it('deduplicates repeated Markdown and bare local paths ignoring slash direction and case', () => {
    const text = [
      '![First](C:\\Temp\\Shot.PNG)',
      'Also saved at `c:/temp/shot.png`',
      '![Second](c:/temp/shot.png)',
    ].join('\n');
    expect(parseMessageSegments(text)).toEqual([
      { type: 'image', alt: 'First', src: 'C:\\Temp\\Shot.PNG' },
      { type: 'text', text: 'Also saved at `c:/temp/shot.png`' },
    ]);
  });

  it('supports angle-bracketed paths with spaces/parentheses and file:/// URIs', () => {
    const text =
      '![Diagram](<C:\\My Shots\\shot (1).png>)\n![Uri](file:///C:/Users/demo/out.png)';
    expect(parseMessageSegments(text)).toEqual([
      { type: 'image', alt: 'Diagram', src: 'C:\\My Shots\\shot (1).png' },
      { type: 'image', alt: 'Uri', src: 'file:///C:/Users/demo/out.png' },
    ]);
  });

  it('leaves plain prose with no images untouched', () => {
    const text = 'Everything is working cleanly.';
    expect(parseMessageSegments(text)).toEqual([
      { type: 'text', text: 'Everything is working cleanly.' },
    ]);
    expect(parseMessageSegments('')).toEqual([]);
  });
});

describe('synthesis and sanitization helpers', () => {
  it('strips delegate markup and echoed routing instructions while preserving runnable HTML preview', () => {
    const raw = [
      '[0 - Halo Auto Wire Team]',
      'Available teammates (0 - Halo reuses open Together windows or auto-opens a new window for any teammate you delegate to):',
      '- codex (Codex): Backend, Debugging [already open]',
      '- gemini (Gemini): Research, Frontend/UI [auto-opens]',
      'If this task is simple, answer directly.',
      'If a teammate should handle a subtask, include one or more tags like:',
      '<delegate to="codex">Build ```html <!doctype html><html><body>LEAK</body></html> ```</delegate>',
      'If building a UI/web prototype, include one complete runnable ```html ... ``` block so 0 - Halo Play Preview can run it.',
      'Final cohesive answer here.',
      '```html',
      '<!doctype html><html><body>REAL</body></html>',
      '```',
      '</delegate>',
      '<delegate to="gemini">Unclosed tail should be removed',
    ].join('\n');

    const cleaned = sanitizeFinalAnswer(raw);
    expect(cleaned).not.toContain('<delegate');
    expect(cleaned).not.toContain('</delegate>');
    expect(cleaned).not.toContain('[0 - Halo Auto Wire Team]');
    expect(cleaned).not.toContain('Available teammates');
    expect(cleaned).not.toContain('If this task is simple');
    expect(cleaned).not.toContain('LEAK');
    expect(cleaned).not.toContain('Unclosed tail');
    expect(cleaned).toContain('Final cohesive answer here.');
    expect(extractPreviewHtml(cleaned)).toBe('<!doctype html><html><body>REAL</body></html>');
  });

  it('builds a structured lead synthesis prompt with completed and failed workers and anti-recursion rules', () => {
    const prompt = buildLeadSynthesisPrompt({
      originalRequest: 'Ship the landing page',
      leadName: 'Claude',
      leadInitialNotes: 'Splitting work.\n<delegate to="codex">Check API</delegate>',
      workerResults: [
        {
          workerName: 'Codex',
          providerId: 'codex',
          task: 'Check API',
          status: 'ok',
          reply: 'API returns 200 OK.',
        },
        {
          workerName: 'Gemini',
          providerId: 'gemini',
          task: 'Draft UI',
          status: 'failed',
          error: 'Rate limit exceeded',
        },
      ],
    });

    expect(prompt).toContain('[0 - Halo Team Synthesis]');
    expect(prompt).toContain('Original request:\nShip the landing page');
    expect(prompt).toContain('Your initial notes:\nSplitting work.');
    expect(prompt).not.toContain('<delegate to="codex">Check API</delegate>');
    expect(prompt).toContain('[Worker 1: Codex]');
    expect(prompt).toContain('Status: Completed');
    expect(prompt).toContain('API returns 200 OK.');
    expect(prompt).toContain('[Worker 2: Gemini]');
    expect(prompt).toContain('Status: Failed');
    expect(prompt).toContain('Rate limit exceeded');
    expect(prompt).toContain('[0 - Halo Synthesis Instructions]');
    expect(prompt).toContain('Do not delegate again');
  });

  it('builds a truthful synthesis fallback preserving worker replies and stripping delegate markup', () => {
    const fallback = buildSynthesisFallbackAnswer({
      leadName: 'Claude',
      synthesisError: 'Timeout',
      leadInitialNotes: '<delegate to="codex">Hidden</delegate>',
      workerResults: [
        {
          workerName: 'Codex',
          providerId: 'codex',
          task: 'Check API',
          status: 'ok',
          reply: 'API is healthy.\n<delegate to="gemini">No leak</delegate>',
        },
        {
          workerName: 'Gemini',
          providerId: 'gemini',
          task: 'Draft UI',
          status: 'failed',
          error: 'Offline',
        },
      ],
    });

    expect(fallback).toContain('Final synthesis by Claude failed: Timeout');
    expect(fallback).toContain('### Codex');
    expect(fallback).toContain('API is healthy.');
    expect(fallback).toContain('### Failed worker steps');
    expect(fallback).toContain('- Gemini: Offline');
    expect(fallback).not.toContain('<delegate');
    expect(fallback).not.toContain('No leak');
  });

  it('strips an echoed synthesis instructions section generated by buildLeadSynthesisPrompt', () => {
    const prompt = buildLeadSynthesisPrompt({
      originalRequest: 'Summarize findings',
      leadName: 'Claude',
      workerResults: [
        {
          workerName: 'Codex',
          providerId: 'codex',
          task: 'Check tests',
          status: 'ok',
          reply: 'All tests pass.',
        },
      ],
    });
    const marker = '[0 - Halo Synthesis Instructions]';
    const instructionsSection = prompt.slice(prompt.indexOf(marker));
    const echoed = `${instructionsSection}\n\nOnly the clean synthesized answer.`;

    expect(sanitizeFinalAnswer(echoed)).toBe('Only the clean synthesized answer.');
  });
});
