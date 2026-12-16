import type { Editor, JSONContent } from '@tiptap/react';
import type { Node } from '@tiptap/pm/model';
import { parseLessonMarkdown } from '../../../../web/src/lib/learning/markdown';

function renderBlock(editor: Editor, block: JSONContent) {
  const markdown = editor.markdown!.serialize({ type: 'doc', content: [block] });
  if (block.type === 'codeBlock') return markdown;
  // The lesson reader displays text literally, including Markdown escapes and HTML entities.
  return markdown
    .replace(/\\([\\\x60*_[\]~])/g, '$1')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
    .replace(/^&nbsp;$/, '')
    .replace(/^\n|\n$/g, '');
}

// Compare rendered structure rather than whitespace, list markers or heading line numbers.
function comparable(text: string) {
  return JSON.stringify(parseLessonMarkdown(text), (key, value) =>
    key === 'id' ? undefined : value,
  );
}

export class LessonDocument {
  private readonly original = new WeakMap<Node, string>();
  private readonly sources: string[] = [];
  private initialDoc?: Node;
  hasLiteral = false;
  constructor(private readonly source: string) {}

  open(editor: Editor): JSONContent {
    const starts: number[] = [];
    parseLessonMarkdown(this.source, starts);
    const lines = this.source.split(/\r?\n/);
    const content = starts.map((start, i) => {
      const raw = lines
        .slice(start, starts[i + 1])
        .join('\n')
        .replace(/\n(?:[ \t]*\n)*[ \t]*$/, '');
      this.sources[i] = raw;
      // Do not interpret literal HTML as markup, or drop unsupported Markdown tokens.
      if (!/<\/?[a-z][^>]*>/i.test(raw) || raw.trimStart().startsWith('```')) {
        try {
          const blocks = editor.markdown!.parse(raw).content;
          if (
            blocks?.length === 1 &&
            comparable(raw) === comparable(renderBlock(editor, blocks[0]))
          ) {
            const node = editor.schema.nodeFromJSON(blocks[0]);
            node.check();
            return blocks[0];
          }
        } catch {
          // Isolate a parser failure to this block; other blocks remain editable.
        }
      }
      this.hasLiteral = true;
      return { type: 'paragraph', content: [{ type: 'text', text: raw }] };
    });
    return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
  }

  remember(doc: Node) {
    this.initialDoc = doc;
    doc.forEach((node, _, i) => this.original.set(node, this.sources[i] ?? ''));
  }

  read(editor: Editor) {
    const doc = editor.state.doc;
    if (this.initialDoc?.eq(doc)) return this.source;
    const result: string[] = [];
    doc.forEach((node) => {
      const cached = this.original.get(node);
      if (cached !== undefined) {
        result.push(cached);
        return;
      }
      const markdown = renderBlock(editor, node.toJSON());
      this.original.set(node, markdown);
      result.push(markdown);
    });
    return result.join('\n\n');
  }
}
