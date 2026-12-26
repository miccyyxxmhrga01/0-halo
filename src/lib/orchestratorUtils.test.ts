import { describe, expect, it } from 'vitest';
import { parseMarkdownBlocks } from './markdownBlocks';
import {
  extractPreviewHtml,
  formatAionContextBlock,
  parseDelegations,
  summarizeText,
} from './orchestratorUtils';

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
});
