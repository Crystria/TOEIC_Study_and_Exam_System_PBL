import { unzipSync } from 'fflate';
import { safeMarkdownHref } from '../../../../web/src/lib/learning/markdown';

const parts = new Set([
  'word/document.xml',
  'word/styles.xml',
  'word/numbering.xml',
  'word/_rels/document.xml.rels',
]);
const elements = (parent: Element | Document | undefined, tag: string) =>
  Array.from(parent?.getElementsByTagNameNS('*', tag) ?? []);
const child = (parent: Element | undefined, tag: string) =>
  Array.from(parent?.children ?? []).find((e) => e.localName === tag);
const attr = (e: Element | undefined, name = 'val') =>
  Array.from(e?.attributes ?? []).find((a) => a.localName === name)?.value ?? '';
const value = (e: Element | undefined, name: string) => attr(child(e, name));

function readParts(bytes: Uint8Array) {
  let size = 0;
  const xml = new Map<string, Document>();
  try {
    const files = unzipSync(bytes, {
      filter(entry) {
        if (!parts.has(entry.name)) return false;
        size += entry.originalSize;
        if (size > 16 * 1024 * 1024) throw new Error();
        return true;
      },
    });
    for (const [path, data] of Object.entries(files)) {
      const source = new TextDecoder().decode(data);
      if (/<!DOCTYPE/i.test(source)) throw new Error();
      const doc = new DOMParser().parseFromString(source, 'application/xml');
      if (elements(doc, 'parsererror').length) throw new Error();
      xml.set(path, doc);
    }
  } catch {
    throw new Error(
      'Không thể mở tệp Word. Hãy kiểm tra tệp .docx, dung lượng và mật khẩu bảo vệ.',
    );
  }
  return xml;
}

function inline(p: Element, links: Map<string, string>) {
  const pieces: string[] = [];
  let mark = '',
    pending = '';
  function flush() {
    if (!pending) return;
    const body = pending.trim();
    if (mark && body) {
      const start = pending.length - pending.trimStart().length;
      pieces.push(
        pending.slice(0, start) + mark + body + mark + pending.slice(start + body.length),
      );
    } else pieces.push(pending);
    pending = '';
  }
  for (const item of Array.from(p.children)) {
    if (
      item.localName === 'hyperlink' ||
      item.localName === 'ins' ||
      item.localName === 'smartTag'
    ) {
      flush();
      const text = inline(item, links);
      const href = links.get(attr(item, 'id'));
      pieces.push(
        href && safeMarkdownHref(href) && !href.includes(')') && !text.includes(']')
          ? '[' + text + '](' + href + ')'
          : text,
      );
      continue;
    }
    if (item.localName !== 'r') continue;
    const props = child(item, 'rPr');
    const enabled = (name: string) =>
      !!child(props, name) && !['0', 'false', 'off'].includes(value(props, name));
    const style = (enabled('b') ? '**' : '') + (enabled('i') ? '*' : '');
    if (style !== mark) {
      flush();
      mark = style;
    }
    for (const part of Array.from(item.children)) {
      if (part.localName === 't') pending += part.textContent;
      if (part.localName === 'tab') pending += ' ';
      if (['br', 'cr'].includes(part.localName)) {
        flush();
        pieces.push('\n\n');
      }
    }
  }
  flush();
  return pieces.join('').trim();
}

export async function parseLessonWord(file: File) {
  if (!/\.docx$/i.test(file.name))
    throw new Error(
      'Vui lòng chọn tệp Word .docx. Với tệp .doc, hãy lưu lại dưới dạng .docx trong Word.',
    );
  if (file.size > 10 * 1024 * 1024) throw new Error('Tệp Word vượt quá 10 MB.');
  const files = readParts(new Uint8Array(await file.arrayBuffer()));
  const body = elements(files.get('word/document.xml'), 'body')[0];
  if (!body) throw new Error('Không tìm thấy nội dung tài liệu Word hợp lệ.');
  const links = new Map(
    elements(files.get('word/_rels/document.xml.rels'), 'Relationship').map((e) => [
      attr(e, 'Id'),
      attr(e, 'Target'),
    ]),
  );
  const styles = new Map(
    elements(files.get('word/styles.xml'), 'style').map((e) => [attr(e, 'styleId'), e]),
  );
  const numbering = files.get('word/numbering.xml');
  const formats = new Map<string, string>();
  for (const group of elements(numbering, 'abstractNum')) {
    for (const level of elements(group, 'lvl'))
      formats.set(attr(group, 'abstractNumId') + ':' + attr(level, 'ilvl'), value(level, 'numFmt'));
  }
  const nums = new Map(
    elements(numbering, 'num').map((e) => [attr(e, 'numId'), value(e, 'abstractNumId')]),
  );
  const blocks: string[] = [];
  let lastList = '',
    count = 0;
  let title = '';
  let simplified =
    elements(body, 'drawing').length > 0 ||
    elements(body, 'pict').length > 0 ||
    elements(body, 'oMath').length > 0;
  for (const item of Array.from(body.children)) {
    if (item.localName === 'tbl') {
      const rows = Array.from(item.children)
        .filter((e) => e.localName === 'tr')
        .map((row) =>
          Array.from(row.children)
            .filter((e) => e.localName === 'tc')
            .map((cell) =>
              elements(cell, 'p')
                .map((p) => inline(p, links))
                .join(' ')
                .replace(/\s+/g, ' ')
                .replaceAll('|', '\\|'),
            ),
        );
      const cols = rows.reduce((n, row) => Math.max(n, row.length), 0);
      if (!cols || !rows.some((row) => row.some(Boolean))) continue;
      if (rows.length * cols > 50000)
        throw new Error('Bảng quá lớn. Hãy chia tài liệu thành các phần nhỏ hơn.');
      if (elements(item, 'gridSpan').length || elements(item, 'vMerge').length) simplified = true;
      const lines = rows.map(
        (row) => '| ' + Array.from({ length: cols }, (_, i) => row[i] ?? '').join(' | ') + ' |',
      );
      lines.splice(1, 0, '|' + ' --- |'.repeat(cols));
      blocks.push(lines.join('\n'));
      lastList = '';
      continue;
    }
    if (item.localName !== 'p') {
      if (item.localName !== 'sectPr') simplified = true;
      continue;
    }
    const text = inline(item, links);
    if (!text) continue;
    const props = child(item, 'pPr');
    const id = value(props, 'pStyle');
    const style = styles.get(id);
    const name = (value(style, 'name') || id).replace(/\s+/g, '').toLowerCase();
    const heading = /^heading([1-6])$/.exec(name);
    const num = child(props, 'numPr') ?? child(child(style, 'pPr'), 'numPr');
    const numId = value(num, 'numId');
    const depth = value(num, 'ilvl') || '0';
    const format = formats.get(nums.get(numId) + ':' + depth);
    if (!heading && numId !== '0' && (numId || /^list(bullet|number)/.test(name))) {
      const ordered = format ? format !== 'bullet' : name.startsWith('listnumber');
      const key = (numId || name) + ':' + depth;
      const continuation = key === lastList;
      count = continuation ? count + 1 : 1;
      const line = (ordered ? count + '. ' : '- ') + text.replace(/\n+/g, ' ');
      if (continuation) blocks[blocks.length - 1] += '\n' + line;
      else blocks.push(line);
      lastList = key;
      continue;
    }
    lastList = '';
    if (!title && (name === 'title' || heading?.[1] === '1'))
      title = text.replaceAll('*', '').replace(/\s+/g, ' ');
    const level = heading ? Number(heading[1]) : name === 'title' ? 1 : 0;
    blocks.push(
      level ? '#'.repeat(level) + ' ' + text : /^(intense)?quote$/.test(name) ? '> ' + text : text,
    );
  }
  const markdown = blocks.join('\n\n');
  if (!markdown)
    throw new Error('Tệp không có văn bản hoặc bảng để nhập. Ảnh không được chuyển thành văn bản.');
  return {
    markdown,
    title: (title || file.name.replace(/\.docx$/i, '')).slice(0, 255),
    simplified,
  };
}
