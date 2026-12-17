const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { strFromU8, strToU8, unzipSync, zipSync } = require('fflate');
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    'C:/Users/Admin/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright',
);
const base = process.env.CMS_QA_URL || 'http://localhost:3007';
const out = process.env.CMS_QA_OUT || path.resolve('tmp/cms-ui-session31/browser');
if (fs.existsSync(path.join(out, 'browser-report.json')))
  throw new Error('Choose a fresh CMS_QA_OUT');
fs.mkdirSync(out, { recursive: true });
const report = { checks: [], errors: [], forbiddenRequests: [], screenshots: [] };
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jp1sAAAAASUVORK5CYII=',
  'base64',
);
const mp3 = fs.readFileSync(path.resolve('apps/web/public/demo/audio/vocabulary-delivery.mp3'));
let browser, page, width;
const check = (name) => {
  report.checks.push({ width, name });
  console.log('CHECK', width, name);
};
async function tab(label) {
  await page.locator('.ws-tabs').getByRole('link', { name: label, exact: true }).click();
  const routes = {
    'Bài học ngữ pháp': '/lessons',
    'Media cục bộ': '/media',
    'Chủ đề từ vựng': '/topics',
    'Từ vựng': '/vocabulary',
    'Nhóm câu hỏi': '/groups',
    'Ngân hàng câu hỏi': '/questions',
    'Đề thi': '/tests',
  };
  await page.waitForURL((url) => url.pathname === routes[label]);
  if (label === 'Media cục bộ') assert.equal(new URL(page.url()).searchParams.get('keyword'), null);
  await page.locator('.ws-root h1').waitFor();
}
async function preview() {
  await page.getByRole('button', { name: 'Xem trước và kiểm tra', exact: true }).click();
}
async function save() {
  await preview();
  await page.getByRole('button', { name: 'Cập nhật demo trong RAM', exact: true }).click();
  await page.getByRole('link', { name: 'Chỉnh sửa demo', exact: true }).waitFor();
  return new URL(page.url()).pathname.split('/')[2];
}
async function field(name, value) {
  await page.locator('#ws-' + name).fill(value);
}
async function select(name, value) {
  await page.locator('#ws-' + name).selectOption(value);
}
async function create(label, button) {
  await tab(label);
  await page.getByRole('link', { name: button, exact: true }).click();
}
async function edit() {
  await page.waitForURL((url) => /^\/[^/]+\/[^/]+$/.test(url.pathname));
  await page.getByRole('link', { name: 'Chỉnh sửa demo', exact: true }).click();
  await page.locator('.ws-editor-grid form').waitFor();
}
async function geometry() {
  const sizes = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  assert.ok(sizes.scroll <= sizes.client, JSON.stringify({ width, ...sizes }));
}
async function shot(name) {
  const target =
    name === 'question-part7'
      ? '.ws-options'
      : name === 'test-structure'
        ? '.ws-panel article'
        : null;
  if (target) await page.locator(target).first().scrollIntoViewIfNeeded();
  await geometry();
  const file = `${name}-${width}.png`;
  await page.screenshot({ path: path.join(out, file) });
  report.screenshots.push(file);
}
async function backList() {
  await page.getByRole('link', { name: /← Về danh sách/ }).click();
}
async function filter(keyword) {
  await page.locator('input[name=keyword]').fill(keyword);
  await page.getByRole('button', { name: 'Áp dụng bộ lọc' }).click();
  await page.waitForURL((url) => url.searchParams.get('keyword') === keyword);
}
async function confirmDelete() {
  await page.getByRole('button', { name: 'Xóa demo', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận demo' }).click();
}

const vocabularyQueue = () => page.getByRole('table', { name: 'Hàng chờ từ vựng' });
const topicWordLink = (word) => page.getByRole('link', { name: word, exact: true });
const warehouseWord = (word) => page.getByRole('button', { name: word, exact: true });

async function checkSystemAdminLearning() {
  const root = page.locator('[data-system-admin] .ws-root');
  async function assertReadOnly() {
    assert.equal(new URL(page.url()).searchParams.get('demoRole'), 'SYSTEM_ADMIN');
    assert.equal(await root.locator('a[href*="/edit"], a[href*="/new"]').count(), 0);
    const aligned = await root.locator('.vw-list-row-actions').evaluateAll((groups) =>
      groups.every((group) => {
        const row = group.closest('.vw-list-row');
        const right =
          row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight);
        return Math.abs(right - group.lastElementChild.getBoundingClientRect().right) < 1;
      }),
    );
    assert.ok(aligned, 'View details is aligned to the right edge of the row content');
    assert.equal(
      await root
        .getByRole('button', { name: /^(Thêm|Gỡ|Xóa demo|Xóa từ vựng|Nhập Excel)/ })
        .count(),
      0,
    );
  }
  await page.goto(base + '/lessons?demoRole=CONTENT_ADMIN');
  await page.locator('#cms-demo-role').selectOption('SYSTEM_ADMIN');
  await page.waitForURL(
    (url) => url.pathname === '/lessons' && url.searchParams.get('demoRole') === 'SYSTEM_ADMIN',
  );
  const lesson = root.locator('.ws-catalog-card h2 a').first();
  await lesson.waitFor();
  await assertReadOnly();
  await lesson.click();
  await root.locator('.ws-markdown').waitFor();
  await assertReadOnly();
  await tab('Từ vựng');
  await filter('agenda');
  await warehouseWord('agenda').click();
  await root.locator('.vw-demo-word').getByText('chương trình cuộc họp').waitFor();
  await assertReadOnly();
  await tab('Chủ đề từ vựng');
  await root.getByRole('link', { name: 'Văn phòng và thư tín', exact: true }).waitFor();
  await assertReadOnly();
  await root.getByRole('link', { name: 'Văn phòng và thư tín', exact: true }).click();
  await topicWordLink('agenda').waitFor();
  await assertReadOnly();
  await topicWordLink('agenda').click();
  await root.locator('.vw-demo-word').waitFor();
  await assertReadOnly();
  await root.getByRole('link', { name: 'Quay lại chủ đề' }).click();
  await topicWordLink('agenda').waitFor();
  for (const route of ['lessons/new', 'vocabulary/demo-vocabulary-001/edit', 'topics/new']) {
    await page.goto(base + '/' + route + '?demoRole=SYSTEM_ADMIN');
    await root.getByRole('status').filter({ hasText: 'Quản trị hệ thống có quyền xem' }).waitFor();
    assert.equal(await root.locator('form').count(), 0);
  }
  check('System admin can read lessons, words and topics but cannot create, edit or delete them');
}

async function checkSystemAdminAccounts() {
  await page.goto(base + '/users?demoRole=SYSTEM_ADMIN');
  const userRows = page.locator('.account-list-body tbody tr');
  const systemAdmin = userRows.filter({ hasText: 'demo.user05@example.com' });
  await systemAdmin.locator('.account-role-box[data-role=SYSTEM_ADMIN]').waitFor();
  assert.equal(await systemAdmin.locator('.account-role-box[data-role=USER]').count(), 0);
  await userRows.first().locator('a.account-name').click();
  await edit();
  assert.equal(await page.locator('#ws-roles').inputValue(), 'USER');
  await select('roles', 'CONTENT_ADMIN');
  await select('status', 'DISABLED');
  await preview();
  await page.getByRole('button', { name: 'Cập nhật demo trong RAM' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy', exact: true }).click();
  assert.ok(page.url().includes('/edit'));
  await page.getByRole('button', { name: 'Cập nhật demo trong RAM' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận demo' }).click();
  await page.locator('.sys-demo-account-profile [data-status=DISABLED]').waitFor();
  await page.getByRole('link', { name: 'Danh sách người dùng' }).click();
  await page.locator('select[name=role]').selectOption('CONTENT_ADMIN');
  await page.locator('select[name=status]').selectOption('DISABLED');
  await page.getByRole('button', { name: 'Áp dụng bộ lọc' }).click();
  await page.waitForURL(
    (url) =>
      url.searchParams.get('role') === 'CONTENT_ADMIN' &&
      url.searchParams.get('status') === 'DISABLED',
  );
  assert.equal(await userRows.count(), 4);
  assert.equal(await userRows.locator('.account-role-select[data-role=CONTENT_ADMIN]').count(), 4);
  assert.equal(await userRows.locator('.account-status-select[data-status=DISABLED]').count(), 4);
  const contentAdmin = userRows.filter({ hasText: 'demo.user11@example.com' });
  await contentAdmin.locator('.account-role-select[data-role=CONTENT_ADMIN]').waitFor();
  assert.equal(await contentAdmin.locator('.account-role-box[data-role=USER]').count(), 0);
  await geometry();
  check('Role and status filters include all matching accounts, including multi-role accounts');
}

async function chooseVocabularyTopic(picker, topic) {
  await picker.fill(topic);
  await page
    .getByRole('listbox', { name: 'Chủ đề phù hợp' })
    .getByRole('option', { name: topic, exact: true })
    .click();
}

async function stageVocabulary(word, topic, fixedTopic) {
  await page
    .getByRole('button', {
      name: fixedTopic ? 'Thêm từ vựng vào chủ đề' : 'Thêm từ vựng',
      exact: true,
    })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Thông tin từ vựng' });
  if (fixedTopic) {
    const fixed = dialog.getByLabel('Chủ đề', { exact: true });
    assert.equal(await fixed.inputValue(), topic);
    assert.equal(await fixed.isEditable(), false);
  }
  await dialog.getByLabel('Từ vựng', { exact: true }).fill(word);
  await dialog.getByLabel('Từ loại', { exact: true }).fill('noun');
  await dialog.getByLabel('Phiên âm', { exact: true }).fill('/test/');
  await dialog.getByLabel('Nghĩa tiếng Việt', { exact: true }).fill('Từ vựng kiểm tra');
  await dialog.getByLabel('Ví dụ', { exact: true }).fill('This is a workplace example.');
  await dialog.getByLabel('English definition', { exact: true }).fill('A test definition.');
  const stage = dialog.getByRole('button', { name: 'Thêm vào hàng chờ', exact: true });
  if (!fixedTopic) {
    await stage.click();
    await dialog.getByText('Vui lòng chọn chủ đề.', { exact: true }).waitFor();
    assert.equal(await vocabularyQueue().count(), 0);
    await chooseVocabularyTopic(
      dialog.getByRole('combobox', { name: 'Chủ đề', exact: true }),
      topic,
    );
  }
  await stage.click();
  const row = vocabularyQueue().getByRole('row').filter({ hasText: word });
  await row.getByRole('rowheader', { name: word, exact: true }).waitFor();
  await row.getByRole('cell', { name: topic, exact: true }).waitFor();
  assert.equal(await (fixedTopic ? topicWordLink(word) : warehouseWord(word)).count(), 0);
}

async function stageExcelVocabulary(word, topic, fixedTopic) {
  const pendingDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Tải mẫu Excel' }).click();
  const download = await pendingDownload;
  const files = unzipSync(new Uint8Array(fs.readFileSync(await download.path())));
  const sheet = Object.keys(files).find((file) => /^xl\/worksheets\/[^/]+\.xml$/.test(file));
  assert.ok(sheet);
  const xml = strFromU8(files[sheet]);
  const expected = [
    'Từ vựng',
    'Từ loại',
    'Phiên âm',
    'Nghĩa tiếng Việt',
    'Ví dụ',
    'English definition',
  ];
  assert.deepEqual(
    [...xml.matchAll(/<t(?:\s[^>]+)?>([^<]+)<\/t>/g)].map((match) => match[1]),
    expected,
  );
  const data = [word, 'noun', '/test/', 'Từ nhập Excel', 'An example.', 'A test definition.'];
  const cells = data.map(
    (value, column) => `<c r="${'ABCDEF'[column]}2" t="inlineStr"><is><t>${value}</t></is></c>`,
  );
  const row = `<row r="2">${cells.join('')}</row>`;
  files[sheet] = strToU8(xml.replace('</sheetData>', `${row}</sheetData>`));
  const upload = page.getByRole('button', { name: 'Nhập từ Excel' });
  if (!fixedTopic) {
    await upload.click();
    await page
      .getByText('Vui lòng chọn chủ đề trước khi nhập từ Excel.', { exact: true })
      .waitFor();
    await chooseVocabularyTopic(
      page.getByRole('combobox', { name: 'Chủ đề cho tệp Excel' }),
      topic,
    );
  }
  const pendingChooser = page.waitForEvent('filechooser');
  await upload.click();
  const chooser = await pendingChooser;
  await chooser.setFiles({
    name: 'vocabulary-check.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(zipSync(files)),
  });
  const pendingRow = vocabularyQueue().getByRole('row').filter({ hasText: word });
  await pendingRow.getByRole('rowheader', { name: word, exact: true }).waitFor();
  await pendingRow.getByRole('cell', { name: topic, exact: true }).waitFor();
  assert.equal(await (fixedTopic ? topicWordLink(word) : warehouseWord(word)).count(), 0);
}

(async () => {
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  for (width of [1440, 768, 390, 320]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      deviceScaleFactor: 1,
    });
    page = await context.newPage();
    const writes = [];
    await context.exposeBinding('__cmsWrite', (_, type) => writes.push(type));
    await context.addInitScript(() => {
      for (const method of ['setItem', 'removeItem', 'clear']) {
        const old = Storage.prototype[method];
        Storage.prototype[method] = function (...args) {
          window.__cmsWrite(method);
          return old.apply(this, args);
        };
      }
    });
    page.on('pageerror', (e) => report.errors.push({ width, message: e.message }));
    page.on('request', (req) => {
      if (
        (!req.url().startsWith(base) && !req.url().startsWith('blob:')) ||
        req.url().includes('/api/') ||
        req.method() !== 'GET' ||
        req.headers().authorization
      )
        report.forbiddenRequests.push({ width, url: req.url(), method: req.method() });
    });
    page.on('response', (res) => {
      if (res.status() >= 400) report.errors.push({ width, status: res.status(), url: res.url() });
    });
    await checkSystemAdminLearning();
    await checkSystemAdminAccounts();
    if (process.argv.includes('--system-admin')) {
      assert.equal(writes.length, 0);
      assert.deepEqual(await context.cookies(), []);
      await context.close();
      continue;
    }
    await page.goto(base + '/lessons?demoRole=CONTENT_ADMIN&category=legacy');
    await page.waitForURL((url) => !url.searchParams.has('category'));
    assert.equal(await page.locator('select[name=category]').count(), 0);
    await page.getByRole('link', { name: 'Tạo bài học demo' }).click();
    await preview();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'ws-title');
    await page.locator('#ws-title').press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'ws-contentMarkdown');
    await field('title', 'Temporary draft');
    await page.getByRole('button', { name: 'Khôi phục form', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận demo' }).click();
    assert.equal(await page.locator('#ws-title').inputValue(), '');
    await field('title', `QA grammar ${width}`);
    assert.equal(await page.locator('#ws-category').count(), 0);
    await field(
      'contentMarkdown',
      '# Grammar preview\n\n**Safe bold** and `code`\n\n<script>window.__unsafe=1</script>\n\n[unsafe](javascript:alert(1))\n\n- Work example.',
    );
    await preview();
    assert.equal(await page.locator('.ws-preview script').count(), 0);
    assert.equal(await page.locator('.ws-preview a[href^="javascript:"]').count(), 0);
    assert.equal(await page.evaluate(() => window.__unsafe), undefined);
    await field('title', `QA grammar updated ${width}`);
    assert.ok(await page.getByRole('button', { name: 'Cập nhật demo trong RAM' }).isDisabled());
    const lessonId = await save();
    assert.ok(lessonId.startsWith('demo-created-lessons-'));
    await geometry();
    await edit();
    await field('contentMarkdown', 'Updated grammar lesson content');
    await save();
    await page.getByText('Updated grammar lesson content', { exact: true }).waitFor();
    await backList();
    await filter(`QA grammar updated ${width}`);
    assert.equal(await page.locator('.ws-catalog-card').count(), 1);
    await page.locator('.ws-catalog-card h2 a').click();
    await page.waitForURL((url) => url.pathname.includes(lessonId));
    await page.goBack();
    await page.waitForURL((url) => url.pathname === '/lessons');
    assert.ok(new URL(page.url()).searchParams.get('keyword')?.includes('QA grammar'));
    await page.goForward();
    await page.waitForURL((url) => url.pathname.includes(lessonId));
    await page.getByRole('button', { name: 'Xóa demo', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Hủy', exact: true }).click();
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Xóa demo');
    if (width === 1440) await shot('grammar-preview');
    check(
      'Grammar create/validation/safe Markdown/stale preview/update/filter/history/cancel focus',
    );

    await tab('Media cục bộ');
    const input = page.locator('input[type=file]');
    await input.setInputFiles({
      name: 'bad.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg/>'),
    });
    await page.locator('.ws-root [role=alert]').filter({ hasText: 'Chỉ nhận MP3' }).waitFor();
    await input.setInputFiles({
      name: 'huge.mp3',
      mimeType: 'audio/mpeg',
      buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
    });
    await page.locator('.ws-root [role=alert]').filter({ hasText: 'không vượt 5 MB' }).waitFor();
    await input.setInputFiles({
      name: 'broken.mp3',
      mimeType: 'audio/mpeg',
      buffer: Buffer.from('not-mp3'),
    });
    await page
      .locator('.ws-root [role=alert]')
      .filter({ hasText: 'không đọc được file' })
      .waitFor();
    await input.setInputFiles({ name: 'qa-image.png', mimeType: 'image/png', buffer: png });
    await page.getByRole('heading', { name: 'qa-image.png', exact: true }).waitFor();
    await input.setInputFiles({ name: 'qa-audio.mp3', mimeType: 'audio/mpeg', buffer: mp3 });
    await page.getByRole('heading', { name: 'qa-audio.mp3', exact: true }).waitFor();
    await page
      .getByRole('heading', { name: 'qa-audio.mp3', exact: true })
      .getByRole('link')
      .click();
    await page.locator('audio').evaluate(async (a) => {
      await a.play();
    });
    await page.waitForTimeout(300);
    assert.ok(await page.locator('audio').evaluate((a) => a.currentTime > 0));
    await page.locator('audio').evaluate((a) => a.pause());
    check('Media rejects format/oversize/corrupt files; decodes PNG and MP3; audio plays locally');
    await create('Chủ đề từ vựng', 'Tạo chủ đề demo');
    await field('name', `QA topic ${width}`);
    const topicId = await save();
    await page.getByRole('button', { name: 'Thêm từ có sẵn' }).click();
    const attachDialog = page.getByRole('dialog', { name: 'Thêm từ có sẵn' });
    await attachDialog.getByRole('searchbox').fill('handover');
    await attachDialog.getByRole('checkbox', { name: /handover/ }).check();
    await attachDialog.getByRole('button', { name: 'Thêm vào chủ đề (1)' }).click();
    await topicWordLink('handover').waitFor();
    await page
      .getByRole('listitem')
      .filter({ has: topicWordLink('handover') })
      .getByRole('button', { name: 'Gỡ từ khỏi chủ đề' })
      .click();
    await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận demo' }).click();
    await topicWordLink('handover').waitFor({ state: 'hidden' });
    await tab('Từ vựng');
    await page.locator('select[name=topicFilter]').selectOption('unassigned');
    await filter('handover');
    await warehouseWord('handover').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('topicStatus'), 'unassigned');
    await page.locator('select[name=topicFilter]').selectOption('assigned');
    await page.getByRole('button', { name: 'Áp dụng bộ lọc' }).click();
    await page.waitForURL((url) => url.searchParams.get('topicStatus') === 'assigned');
    await warehouseWord('handover').waitFor({ state: 'hidden' });
    await tab('Chủ đề từ vựng');
    await page.locator(`.ws-catalog-card a[href^="/topics/${topicId}?"]`).first().click();
    check(
      'Existing vocabulary attaches to a topic and returns to the unassigned filter when detached',
    );
    await stageVocabulary(`QA term ${width}`, `QA topic ${width}`, true);
    await stageExcelVocabulary(`QA topic import ${width}`, `QA topic ${width}`, true);
    await page.getByRole('button', { name: 'Áp dụng', exact: true }).click();
    await topicWordLink(`QA term ${width}`).waitFor();
    await topicWordLink(`QA topic import ${width}`).waitFor();
    await vocabularyQueue().waitFor({ state: 'hidden' });
    await edit();
    await field('name', `QA topic renamed ${width}`);
    await save();
    assert.ok(await page.getByRole('button', { name: 'Xóa demo', exact: true }).isDisabled());
    await page.getByRole('link', { name: `QA term ${width}`, exact: true }).click();
    await page.getByRole('link', { name: `QA topic renamed ${width}`, exact: true }).waitFor();
    await edit();
    assert.equal(await page.locator('#ws-partOfSpeech').inputValue(), 'noun');
    assert.equal(await page.locator('#ws-englishDefinition').inputValue(), 'A test definition.');
    await field('englishDefinition', 'An updated definition.');
    await save();
    await page.getByText('An updated definition.', { exact: true }).waitFor();
    await tab('Từ vựng');
    assert.equal(await page.getByText('Thêm chủ đề từ vựng', { exact: true }).count(), 0);
    await filter('QA warehouse');
    await stageVocabulary(`QA warehouse word ${width}`, `QA topic renamed ${width}`, false);
    await stageExcelVocabulary(`QA warehouse import ${width}`, `QA topic renamed ${width}`, false);
    await page.getByRole('button', { name: 'Áp dụng', exact: true }).click();
    await warehouseWord(`QA warehouse word ${width}`).waitFor();
    await warehouseWord(`QA warehouse import ${width}`).waitFor();
    await vocabularyQueue().waitFor({ state: 'hidden' });
    if (width === 768) await shot('vocabulary-warehouse');
    check(
      'Topic and warehouse manual/XLSX queue, final apply, vocabulary editing, and topic rename',
    );

    const groups = {};
    for (const part of [3, 4, 6, 7]) {
      await create('Nhóm câu hỏi', 'Tạo nhóm câu hỏi demo');
      await field('title', `QA group ${part} ${width}`);
      await select('part', String(part));
      if (part <= 4) {
        await field('transcript', 'Shared conversation transcript.');
        await select('audioId', audioId);
      } else await field('content', `# Shared Part ${part}\n\nPlease read the workplace notice.`);
      groups[part] = await save();
    }
    await edit();
    await field('content', '# Updated shared Part 7\n\nPlease read the updated notice.');
    await save();
    const questionIds = [];
    for (const part of [1, 2, 3, 3, 4, 5, 6, 7]) {
      await create('Ngân hàng câu hỏi', 'Tạo câu hỏi demo');
      await select('part', String(part));
      await field('stem', `QA question Part ${part} ${width}`);
      await select('difficulty', 'EASY');
      for (const key of ['A', 'B', 'C', 'D'])
        await field(`option-${key}`, `${key} workplace choice.`);
      await select('answer', 'B');
      await field('explanation', 'An original explanation for the demo.');
      if (groups[part]) await select('groupId', groups[part]);
      if (part <= 2) {
        await field('transcript', 'A short original listening transcript.');
        await select('audioId', audioId);
      }
      if (part === 1) await select('imageId', imageId);
      questionIds.push(await save());
      await geometry();
    }
    await edit();
    await field('explanation', 'Updated explanation.');
    await save();
    if (width === 390) await shot('question-part7');
    check(
      'All seven Part forms create/validate/preview; shared stimuli/media inheritance and edit',
    );

    await create('Đề thi', 'Tạo đề thi demo');
    await field('title', `QA Mini ${width}`);
    await select('status', 'DRAFT');
    for (const part of [3, 4, 6, 7])
      await page
        .locator('.ws-picker > div')
        .filter({ hasText: `QA group ${part} ${width}` })
        .getByRole('button', { name: 'Thêm nhóm', exact: true })
        .click();
    for (const part of [1, 2, 5])
      await page
        .locator('.ws-picker > div')
        .filter({ hasText: `QA question Part ${part} ${width}` })
        .getByRole('button', { name: 'Thêm câu', exact: true })
        .click();
    await preview();
    await page.locator('.ws-root [role=alert]').waitFor();
    assert.ok(await page.getByRole('button', { name: 'Cập nhật demo trong RAM' }).isDisabled());
    await page.getByRole('button', { name: 'Sắp theo Part 1–7' }).click();
    await select('type', 'FULL');
    await field('durationSeconds', '7200');
    await preview();
    await page.locator('.ws-root [role=alert]').waitFor();
    await select('type', 'MINI');
    await field('durationSeconds', '1800');
    const testId = await save();
    assert.ok(await page.getByText(/8 câu · DRAFT/).count());
    await page
      .locator('.ws-panel details')
      .filter({ has: page.locator('summary').filter({ hasText: 'Câu 1' }) })
      .first()
      .locator('summary')
      .click();
    await edit();
    await page.getByRole('button', { name: 'Xuống mục 1', exact: true }).click();
    await preview();
    await page.locator('.ws-root [role=alert]').waitFor();
    await page.getByRole('button', { name: 'Sắp theo Part 1–7' }).click();
    await save();
    if (width === 320) await shot('test-structure');
    check(
      'Test adds questions/whole groups, sorts/reorders, validates duration/full count, previews and updates structure',
    );
    await tab('Ngân hàng câu hỏi');
    await filter(`QA question Part 1 ${width}`);
    await page.locator('.ws-catalog-card h2 a').click();
    await confirmDelete();
    await page.locator('.ws-root [role=alert]').waitFor();
    check('Question deletion protects test references');

    await tab('Media cục bộ');
    await page
      .getByRole('heading', { name: 'qa-image.png', exact: true })
      .getByRole('link')
      .click();
    await confirmDelete();
    await tab('Ngân hàng câu hỏi');
    await filter(`QA question Part 1 ${width}`);
    await page.locator('.ws-catalog-card h2 a').click();
    await page.locator('.ws-warning summary').click();
    await page.getByText(/Part 1 cần hình ảnh/).waitFor();
    assert.equal(await page.locator('img').count(), 0);
    check('Media deletion removes all references and exposes missing required data');

    await tab('Đề thi');
    await filter(`QA Mini ${width}`);
    await page.locator('.ws-catalog-card h2 a').click();
    await edit();
    await page.getByRole('button', { name: 'Loại câu', exact: true }).first().click();
    await save();
    await confirmDelete();
    await tab('Từ vựng');
    await filter(`QA term ${width}`);
    const wordToDelete = warehouseWord(`QA term ${width}`);
    await page
      .locator('.vw-list-row')
      .filter({ has: wordToDelete })
      .getByRole('button', { name: 'Xóa từ vựng', exact: true })
      .click();
    await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận demo' }).click();
    await wordToDelete.waitFor({ state: 'hidden' });
    await tab('Chủ đề từ vựng');
    await filter(`QA topic renamed ${width}`);
    await page.locator('.ws-catalog-card h2 a').click();
    await page.getByRole('button', { name: 'Gỡ tất cả từ', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận demo' }).click();
    await confirmDelete();
    await tab('Từ vựng');
    await page.locator('select[name=topicFilter]').selectOption('unassigned');
    await filter(`QA warehouse word ${width}`);
    await warehouseWord(`QA warehouse word ${width}`).waitFor();
    await tab('Nhóm câu hỏi');
    await filter(`QA group 7 ${width}`);
    await page.locator('.ws-catalog-card h2 a').click();
    await confirmDelete();
    await tab('Ngân hàng câu hỏi');
    await filter(`QA question Part 7 ${width}`);
    await page.locator('.ws-catalog-card h2 a').click();
    await page.locator('.ws-warning summary').click();
    await page.getByText('Part 6–7 cần nhóm có nội dung dùng chung.', { exact: true }).waitFor();
    await tab('Bài học ngữ pháp');
    await filter(`QA grammar updated ${width}`);
    await page.locator('.ws-catalog-card h2 a').click();
    await confirmDelete();
    check(
      'Test removes a question and deletes; word/topic/group/lesson delete confirmations update lists and references',
    );
    await tab('Ngân hàng câu hỏi');
    await filter(`QA question Part 1 ${width}`);
    await page.locator('.ws-catalog-card h2 a').click();

    await page.reload();
    await page.getByRole('heading', { name: 'Không tìm thấy bản ghi demo' }).waitFor();
    await backList();
    await tab('Bài học ngữ pháp');
    await filter(`QA grammar updated ${width}`);
    assert.equal(await page.locator('.ws-catalog-card').count(), 0);
    check('Reload resets RAM and created IDs become explicit not-found');

    await page.goto(base + '/audit-logs?demoRole=SYSTEM_ADMIN');
    await page.locator('.audit-results[aria-busy=false]').waitFor();
    assert.equal(await page.getByRole('button', { name: /Xóa demo|Cập nhật demo/ }).count(), 0);
    await page.goto(base + '/users?demoRole=CONTENT_ADMIN');
    assert.equal(await page.locator('.ws-root').count(), 0);
    await page.goto(base + '/lessons?demoRole=CONTENT_ADMIN&lessonPreview=error');
    await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
    await page.locator('.ws-catalog-card').first().waitFor();
    await page.goto(base + '/lessons?demoRole=CONTENT_ADMIN&lessonPreview=empty');
    await page.getByRole('heading', { name: 'Chưa có kết quả' }).waitFor();
    await page.goto(base + '/lessons?demoRole=CONTENT_ADMIN&lessonPreview=slow');
    await page.locator('.ws-results[aria-busy=false] .ws-catalog-card').first().waitFor();
    await geometry();

    if (width < 1024) {
      await page.locator('.cms-menu-trigger').focus();
      await page.keyboard.press('Enter');
      await page.locator('.cms-drawer[open]').waitFor();
      await page.keyboard.press('Escape');
      assert.equal(
        await page.evaluate(() => document.activeElement.classList.contains('cms-menu-trigger')),
        true,
      );
    }
    await page.goto(base + '/media/new?demoRole=CONTENT_ADMIN');
    await page.getByRole('heading', { name: 'Không tìm thấy bản ghi demo' }).waitFor();
    await page.goto(base + '/login');
    await page.locator('button[type=submit]').click();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'cms-email');
    assert.equal(await page.locator('#cms-email').getAttribute('aria-invalid'), 'true');
    check('Keyboard field order, mobile menu Escape/focus and login validation regression');

    const storage = await page.evaluate(() => ({
      local: localStorage.length,
      session: sessionStorage.length,
    }));
    assert.deepEqual(storage, { local: 0, session: 0 });
    assert.equal(writes.length, 0);
    assert.deepEqual(await context.cookies(), []);
    check(
      'Audit stays read-only, persona routing, error/retry/empty/slow, no storage/API/auth writes',
    );
    await context.close();
  }
  report.completed = true;
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.forbiddenRequests, []);
})()
  .catch((e) => {
    report.failure = e.stack;
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    fs.writeFileSync(path.join(out, 'browser-report.json'), JSON.stringify(report, null, 2));
    await browser?.close();
  });
