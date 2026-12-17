import { strToU8, unzipSync, zipSync } from 'fflate';
import type { VocabularyInput } from './content-api';
import { vocabularyFields } from './vocabulary-fields';

const MAX_WORKBOOK_BYTES = 4 * 1024 * 1024;
const MAX_XML_BYTES = 16 * 1024 * 1024;
const MAX_WORDS = 5000;
const WORKBOOK = 'xl/workbook.xml';
const WORKBOOK_RELATIONSHIPS = 'xl/_rels/workbook.xml.rels';
const SHARED_STRINGS = 'xl/sharedStrings.xml';
const WORKSHEET_PATH = /^xl\/worksheets\/[^/]+\.xml$/;
const SPREADSHEET_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const PACKAGE_NS = 'http://schemas.openxmlformats.org/package/2006';
const RELATIONSHIPS_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

export const vocabularyWorkbookMimeType =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function createVocabularyWorkbookTemplate(
  scope: 'admin' | 'personal' = 'admin',
): Uint8Array<ArrayBuffer> {
  const fields =
    scope === 'personal'
      ? vocabularyFields.filter(([name]) => name !== 'partOfSpeech' && name !== 'englishDefinition')
      : vocabularyFields;
  const headerCells = fields.map(
    ([, label], index) =>
      `<c r="${String.fromCharCode(65 + index)}1" t="inlineStr"><is><t>${label}</t></is></c>`,
  );
  return zipSync({
    '[Content_Types].xml': strToU8(`<Types xmlns="${PACKAGE_NS}/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="${vocabularyWorkbookMimeType}.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
    </Types>`),
    '_rels/.rels': strToU8(`<Relationships xmlns="${PACKAGE_NS}/relationships">
      <Relationship Id="rId1" Type="${RELATIONSHIPS_NS}/officeDocument" Target="xl/workbook.xml"/>
    </Relationships>`),
    [WORKBOOK]: strToU8(`<workbook xmlns="${SPREADSHEET_NS}" xmlns:r="${RELATIONSHIPS_NS}">
      <bookViews><workbookView/></bookViews>
      <sheets><sheet name="Từ vựng" sheetId="1" r:id="rId1"/></sheets>
    </workbook>`),
    [WORKBOOK_RELATIONSHIPS]: strToU8(`<Relationships xmlns="${PACKAGE_NS}/relationships">
      <Relationship Id="rId1" Type="${RELATIONSHIPS_NS}/worksheet" Target="worksheets/sheet1.xml"/>
    </Relationships>`),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet xmlns="${SPREADSHEET_NS}">
      <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
      <cols>
        <col min="1" max="3" width="20" customWidth="1"/>
        <col min="4" max="6" width="32" customWidth="1"/>
      </cols>
      <sheetData><row r="1">${headerCells.join('')}</row></sheetData>
    </worksheet>`),
  });
}

const headers = {
  word: ['tu vung', 'word', 'vocabulary'],
  partOfSpeech: ['tu loai', 'part of speech'],
  phonetic: ['phien am', 'phien am ipa', 'phonetic', 'pronunciation', 'ipa'],
  definition: ['nghia viet', 'nghia tieng viet', 'vietnamese meaning', 'vietnamese definition'],
  englishDefinition: ['english definition', 'dinh nghia tieng anh'],
  example: ['vi du', 'vi du tieng anh', 'example', 'examples'],
} as const;

type Field = keyof typeof headers;
type Columns = Map<Field, string>;
type Row = { number: number; cells: Map<string, string>; invalidCells: Set<string> };

export type VocabularyWorkbookRow = {
  rowNumber: number;
  input: VocabularyInput;
};
export type VocabularyWorkbookIssue = { rowNumber: number; message: string };
export type ParsedVocabularyWorkbook = {
  sheetName: string;
  rows: VocabularyWorkbookRow[];
  issues: VocabularyWorkbookIssue[];
};

function normalized(value: string) {
  return value.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();
}

function children(element: Document | Element, name: string) {
  return Array.from(element.getElementsByTagNameNS('*', name));
}

function xmlReader(bytes: Uint8Array) {
  let totalBytes = 0;
  let parts: ReturnType<typeof unzipSync>;
  try {
    parts = unzipSync(bytes, {
      filter(entry) {
        if (
          entry.name !== WORKBOOK &&
          entry.name !== WORKBOOK_RELATIONSHIPS &&
          entry.name !== SHARED_STRINGS &&
          !WORKSHEET_PATH.test(entry.name)
        ) {
          return false;
        }
        totalBytes += entry.originalSize;
        if (totalBytes > MAX_XML_BYTES) throw new Error();
        return true;
      },
    });
  } catch {
    throw new Error('Không thể mở tệp Excel .xlsx. Hãy kiểm tra định dạng và kích thước tệp.');
  }

  const parser = new DOMParser();
  const decoder = new TextDecoder();
  return (path: string) => {
    const content = parts[path];
    if (!content) return undefined;
    const document = parser.parseFromString(decoder.decode(content), 'application/xml');
    if (document.doctype || children(document, 'parsererror').length) {
      throw new Error('Tệp Excel chứa dữ liệu XML không hợp lệ.');
    }
    return document;
  };
}

function excelText(element: Element) {
  return Array.from(element.children)
    .map((child) => {
      if (child.localName === 't') return child.textContent ?? '';
      if (child.localName === 'r') return children(child, 't')[0]?.textContent ?? '';
      return '';
    })
    .join('');
}

function worksheetRows(sheet: Document, sharedStrings: string[]): Row[] {
  let previousNumber = 0;
  return children(sheet, 'row').map((row) => {
    const cells = new Map<string, string>();
    const invalidCells = new Set<string>();
    let cellRowNumber: string | undefined;
    for (const cell of Array.from(row.children)) {
      const address = cell.getAttribute('r')?.match(/^([A-Z]+)([1-9]\d*)$/);
      if (!address) continue;
      const [, column, number] = address;
      cellRowNumber ??= number;
      const type = cell.getAttribute('t');
      const cached = children(cell, 'v')[0];
      const raw = cached?.textContent ?? '';
      const inline = type === 'inlineStr' ? children(cell, 'is')[0] : undefined;
      const value = inline
        ? excelText(inline)
        : type === 's' && raw
          ? sharedStrings[Number(raw)]
          : raw;
      const missingFormulaResult =
        !raw && !inline && (!cached || type !== 'str') && children(cell, 'f').length > 0;
      if (type === 'e' || (type === 's' && raw && value === undefined) || missingFormulaResult) {
        invalidCells.add(column);
        continue;
      }
      if (value?.trim()) cells.set(column, value.trim());
    }
    const number = Number(row.getAttribute('r') ?? cellRowNumber);
    previousNumber = Number.isSafeInteger(number) && number > 0 ? number : previousNumber + 1;
    return { number: previousNumber, cells, invalidCells };
  });
}

function columnMap(row: Row): Columns {
  const columns: Columns = new Map();
  for (const [column, label] of row.cells) {
    const field = (Object.keys(headers) as Field[]).find((key) =>
      (headers[key] as readonly string[]).includes(normalized(label)),
    );
    if (field) columns.set(field, column);
  }
  return columns;
}

function readWords(rows: Row[], columns: Columns) {
  const entries: VocabularyWorkbookRow[] = [];
  const issues: VocabularyWorkbookIssue[] = [];
  const mappedColumns = Array.from(columns.values());
  let checkedRows = 0;

  for (const row of rows) {
    if (!mappedColumns.some((column) => row.cells.has(column) || row.invalidCells.has(column))) {
      continue;
    }
    checkedRows++;
    if (checkedRows > MAX_WORDS) throw new Error('Tệp vượt giới hạn 5.000 dòng từ vựng.');

    const get = (field: Field) => row.cells.get(columns.get(field) ?? '') ?? '';
    const messages: string[] = [];
    for (const [field, label, limit] of vocabularyFields) {
      const value = get(field);
      if (row.invalidCells.has(columns.get(field) ?? '')) {
        messages.push(`Ô “${label}” chứa lỗi Excel.`);
      } else if (!value && (field === 'word' || field === 'definition')) {
        messages.push(`Thiếu “${label}”.`);
      } else if (value.length > limit) {
        messages.push(`“${label}” vượt quá ${limit.toLocaleString('vi-VN')} ký tự.`);
      }
    }
    if (messages.length) {
      issues.push({ rowNumber: row.number, message: messages.join(' ') });
      continue;
    }

    entries.push({
      rowNumber: row.number,
      input: {
        word: get('word'),
        definition: get('definition'),
        partOfSpeech: get('partOfSpeech'),
        phonetic: get('phonetic'),
        example: get('example'),
        englishDefinition: get('englishDefinition'),
      },
    });
  }

  if (!checkedRows) throw new Error('Bảng Excel không có dòng từ vựng để nhập.');
  return { entries, issues };
}

export async function parseVocabularyWorkbook(file: File): Promise<ParsedVocabularyWorkbook> {
  if (!/\.xlsx$/i.test(file.name) || !file.size || file.size > MAX_WORKBOOK_BYTES) {
    throw new Error('Hãy chọn một tệp Excel .xlsx có dung lượng tối đa 4 MiB.');
  }
  const readXml = xmlReader(new Uint8Array(await file.arrayBuffer()));
  const workbook = readXml(WORKBOOK);
  const relationships = readXml(WORKBOOK_RELATIONSHIPS);
  if (!workbook || !relationships) throw new Error('Tệp không phải là sổ Excel .xlsx hợp lệ.');

  const shared = readXml(SHARED_STRINGS);
  const sharedStrings = shared ? children(shared, 'si').map(excelText) : [];
  const targets = new Map(
    children(relationships, 'Relationship')
      .filter((rel) => rel.getAttribute('Type')?.endsWith('/worksheet'))
      .filter((rel) => rel.getAttribute('TargetMode') !== 'External')
      .map((rel) => [rel.getAttribute('Id'), rel.getAttribute('Target')]),
  );
  const sheets = children(workbook, 'sheet');
  // Prefer the vocabulary sheet even if a supplementary sheet has similar headings.
  const vocabularySheet = sheets.find(
    (sheet) => normalized(sheet.getAttribute('name') ?? '') === 'tu vung',
  );

  for (const sheet of vocabularySheet ? [vocabularySheet] : sheets) {
    const id = Array.from(sheet.attributes).find((attr) => attr.localName === 'id')?.value;
    const target = id ? targets.get(id) : undefined;
    if (!target) continue;
    const resolved = new URL(target, `https://workbook.invalid/${WORKBOOK}`);
    const path = resolved.pathname.slice(1);
    if (resolved.hostname !== 'workbook.invalid' || !WORKSHEET_PATH.test(path)) continue;
    const document = readXml(path);
    if (!document) continue;
    const rows = worksheetRows(document, sharedStrings);
    for (const [index, row] of rows.entries()) {
      const columns = columnMap(row);
      if (!columns.has('word') || !columns.has('definition')) continue;
      const { entries, issues } = readWords(rows.slice(index + 1), columns);
      return { sheetName: sheet.getAttribute('name') || 'Từ vựng', rows: entries, issues };
    }
  }
  throw new Error('Không tìm thấy bảng có cột Từ vựng và Nghĩa tiếng Việt.');
}
