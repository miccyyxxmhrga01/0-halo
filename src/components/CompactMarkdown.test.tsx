import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { CompactMarkdown, InlineText } from './CompactMarkdown';

it('formats emphasis containing code and escapes provider markup', () => {
  const html = renderToStaticMarkup(<CompactMarkdown text={'*See `stock`* **now** <img src=x>'} />);
  expect(html).toContain('<em>See <code');
  expect(html).toContain('stock</code></em>');
  expect(html).toContain('now</strong>');
  expect(html).toContain('&lt;img src=x&gt;');
});

it('cleans clipped trace labels without losing literal operators', () => {
  const html = renderToStaticMarkup(<InlineText summary text={'`x**2` and 3 * 4. **Corrected f…'} />);
  expect(html).toContain('x**2</code> and 3 * 4. Corrected f…');
  expect(renderToStaticMarkup(<InlineText text="**unfinished…" />)).toBe('**unfinished…');
});
