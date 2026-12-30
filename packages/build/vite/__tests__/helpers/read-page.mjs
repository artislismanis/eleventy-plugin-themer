import { parse, parseFragment } from 'parse5';

const INLINE = 'a b button code em i img input label small span strong svg time'.split(' ');

const childrenOf = (node) => (node.content ?? node).childNodes ?? [];
const rawTextOf = (node) => childrenOf(node).map((child) => child.value ?? '');

function textOf(node, isExact = false) {
  if (['script', 'style', 'noscript', 'template'].includes(node.tagName)) return '';
  const keepsSpace = isExact || ['pre', 'textarea'].includes(node.tagName);
  const text = childrenOf(node)
    .map((child) => {
      if (child.value === undefined) return textOf(child, keepsSpace);
      return keepsSpace
        ? child.value.replaceAll(' ', '␠').replaceAll('\n', '␤')
        : child.value.replace(/[ \t\n\r\f]+/g, ' ');
    })
    .join('');
  return INLINE.includes(node.tagName) ? text : `\n${text}\n`;
}

/**
 * What a browser gets from a page: its elements in order, its visible text and its inline scripts.
 * The elements inside templates, script templates and `srcdoc` pages count too.
 */
export function readPage(html, { isPart = false, ...parserOptions } = {}) {
  const root = isPart ? parseFragment(html, parserOptions) : parse(html, parserOptions);
  const elements = [];
  const scripts = [];

  const visit = (node) => {
    const attrs = Object.fromEntries((node.attrs ?? []).map(({ name, value }) => [name, value]));
    if (node.tagName) {
      const handlers = Object.keys(attrs).filter((name) => name.startsWith('on'));
      elements.push([node.tagName, attrs.title, attrs.href, ...handlers]);
    }
    if (attrs.srcdoc) elements.push(...readPage(attrs.srcdoc).elements);
    if (node.tagName === 'script') {
      const source = rawTextOf(node).join('');
      if (/template/.test(attrs.type))
        elements.push(...readPage(source, { isPart: true }).elements);
      else if (!attrs.type) scripts.push(source);
    }
    childrenOf(node).forEach(visit);
  };
  visit(root);

  const text = textOf(root)
    .replace(/ *\n[ \n]*/g, '\n')
    .replace(/ +/g, ' ')
    .trim();
  return { elements, text, scripts };
}
