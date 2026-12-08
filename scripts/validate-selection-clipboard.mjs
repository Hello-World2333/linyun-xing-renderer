import { chromium } from '/home/linhui/.cache/pw-scratch/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1080 } });
page.setDefaultTimeout(5000);
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const glyph = 'lr(water head)';
const article = `${glyph} line() ${glyph} be noun line() ${glyph} de radicial be water and head line() line() ${glyph} de symbol`;
async function drop(selector, mime, payload, ctrlKey = false) {
    await page.locator(selector).evaluate((el, { mime, payload, ctrlKey }) => {
        const dataTransfer = new DataTransfer(); dataTransfer.setData(mime, JSON.stringify(payload));
        el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer, ctrlKey }));
    }, { mime, payload, ctrlKey });
}
const clipWords = () => page.evaluate(() => JSON.parse(localStorage.getItem('linyun-xing-renderer.clip.v1')).map(n => n.word));
try {
    await page.addInitScript(({ article, glyph }) => {
        localStorage.clear();
        const now = new Date().toISOString();
        localStorage.setItem('linyun-xing-renderer.messages.v1', JSON.stringify([
            { id: 'paper', dsl: 'head water think', draftRows: [[{ kind: 'word', word: 'head' }, { kind: 'word', word: 'water' }, { kind: 'word', word: 'think' }]], createdAt: now, updatedAt: now },
            { id: 'article', dsl: article, createdAt: now, updatedAt: now },
        ]));
        localStorage.setItem('linyun-xing-renderer.active-message.v1', 'paper');
        localStorage.setItem('linyun-xing-renderer.notes.v1', JSON.stringify({ [glyph]: '测试备注很长用于验证词性不应被拉宽' }));
    }, { article, glyph });
    await page.goto('http://127.0.0.1:5173');
    await page.locator('[data-cell="0-0"]').click();
    await page.locator('[data-cell="0-1"]').click({ modifiers: ['Control'] });
    assert.equal(await page.locator('.grid-square[aria-selected="true"]').count(), 2, `board selection; toolbar=${await page.locator('.selection-bar').innerText()}`);
    await page.locator('.selection-bar button').filter({ hasText: '复制选中' }).click();
    assert.equal(await page.locator('.clip-square').count(), 2);
    await page.locator('[data-cell="0-0"] .nbox-copy').first().click();
    assert.equal(await page.locator('.clip-square').count(), 4, 'hover copy copies entire group');
    // Move the first clipboard item to the end without Ctrl, then duplicate it with Ctrl.
    await drop('.clipboard-row', 'text/xing-cell', { row: 0, col: 0, from: 'clip' });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('linyun-xing-renderer.clip.v1'))?.[3]?.word === 'head');
    assert.deepEqual(await clipWords(), ['water', 'head', 'water', 'head']);
    await drop('.clipboard-row', 'text/xing-cell', { row: 0, col: 0, from: 'clip' }, true);
    assert.equal(await page.locator('.clip-square').count(), 5);
    await page.locator('[data-clip-index="0"]').click();
    await page.locator('[data-clip-index="2"]').click({ modifiers: ['Control'] });
    assert.equal(await page.locator('.clip-square[aria-selected="true"]').count(), 2);
    assert.equal(await page.locator('.grid-square[aria-selected="true"]').count(), 0);
    await page.keyboard.press('Control+c');
    assert.equal(await page.locator('.clip-square').count(), 7);
    await drop('.clipboard-row', 'text/xing-batch', { cells: [{ row: 0, col: 0 }, { row: 0, col: 2 }], from: 'clip' });
    assert.equal(await page.locator('.clip-square').count(), 7, 'group move preserves count');
    await drop('.clipboard-row', 'text/xing-batch', { cells: [{ row: 0, col: 0 }, { row: 0, col: 1 }], from: 'clip' }, true);
    assert.equal(await page.locator('.clip-square').count(), 9);
    await page.locator('button').filter({ hasText: /^撤销$/ }).click();
    assert.equal(await page.locator('.clip-square').count(), 7, 'clipboard action has one undo step');
    const area = await page.locator('.clipboard-row').boundingBox();
    const first = await page.locator('[data-clip-index="0"]').boundingBox();
    const second = await page.locator('[data-clip-index="1"]').boundingBox();
    await page.mouse.move(area.x + 2, area.y + 2);
    await page.mouse.down();
    await page.mouse.move(second.x + second.width - 1, first.y + first.height - 1, { steps: 8 });
    await page.mouse.up();
    assert.equal(await page.locator('.clip-square[aria-selected="true"]').count(), 2, 'clipboard supports blank-area marquee selection');
    await page.locator('.palette').getByText('备注字形', { exact: true }).click();
    const noted = page.locator('.palette [data-noted-glyph]');
    await noted.waitFor();
    assert.equal(await noted.locator('.dictionary-article-data').count(), 0);
    const paletteActions = await noted.locator('button').evaluateAll(buttons => buttons.map(button => {
        const rect = button.getBoundingClientRect();
        return { width: rect.width, height: rect.height, left: rect.left, right: rect.right, text: button.innerText.trim() };
    }));
    assert.equal(paletteActions.length, 2);
    assert(paletteActions.every(button => button.width === button.height && button.width === 40 && !button.text), 'palette uses square icon actions');
    assert(paletteActions[1].left - paletteActions[0].right >= 6, 'palette actions have spacing');
    await page.getByPlaceholder('在字典中搜索……').fill('测试备注');
    const dictionaryActions = page.locator('.dict-results [data-noted-glyph] .dictionary-card-actions');
    await dictionaryActions.waitFor();
    assert.match(await dictionaryActions.innerText(), /使用/);
    assert.match(await dictionaryActions.innerText(), /词条/);
    const actionBoxes = await dictionaryActions.locator('button').evaluateAll(buttons => buttons.map(button => {
        const rect = button.getBoundingClientRect(); return { top: rect.top, bottom: rect.bottom };
    }));
    assert(actionBoxes.length === 2 && actionBoxes[0].top === actionBoxes[1].top, 'dictionary text actions share one row');
    await noted.getByRole('button', { name: '打开字典条目', exact: true }).click();
    await page.waitForFunction(() => localStorage.getItem('linyun-xing-renderer.active-message.v1') === 'article');
    await page.locator('.cm-editor').waitFor();
    assert.match(await page.locator('.cm-content').innerText(), /water and head/);
    assert.deepEqual(errors, []);
    console.log('PASS board group button/hover copy, clipboard multiselect/copy/move/Ctrl-copy/undo, noted display and article navigation');
} finally { await browser.close(); }
