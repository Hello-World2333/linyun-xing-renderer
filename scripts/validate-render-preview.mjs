import { chromium } from '/home/linhui/.cache/pw-scratch/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
try {
    await page.goto('http://127.0.0.1:5173');
    await page.getByText('源码', { exact: true }).click();
    const editor = page.getByRole('textbox', { name: '兴语 XCL 编辑器' });
    // Adjacent expressions, nested compositions, whitespace and multiple rows.
    const source = 'head|lr(head ud(think head)) line()\n  de head';
    await editor.fill(source);
    await page.waitForTimeout(200);
    const expected = ['head', '|', 'lr(head ud(think head))', 'de', 'head'];
    const cells = page.locator('.source-preview-paper .render-cell');
    assert.equal(await cells.count(), expected.length);
    for (let index = 0; index < expected.length; index++) {
        await cells.nth(index).click();
        assert.equal(await page.evaluate(() => window.getSelection().toString()), expected[index]);
        assert.equal(await cells.nth(index).evaluate(el => el.classList.contains('render-cell-selected')), true,
            'selection remains on the clicked cell, including adjacent expressions');
    }
    await page.locator('.render-settings-title').click();
    const scale = page.getByRole('spinbutton', { name: '渲染缩放' });
    await scale.fill('0.01');
    await scale.blur();
    assert.equal(await scale.inputValue(), '0.01');
    // The picker reports rgb()/rgba(); picked colors must stick instead of snapping back to the default.
    const foreground = page.locator('.render-settings-colors .ant-color-picker-trigger').first();
    await foreground.click();
    const hexInput = page.locator('.ant-popover:visible .ant-color-picker-hex-input input');
    await hexInput.fill('00ff00');
    await hexInput.press('Enter');
    await page.keyboard.press('Escape');
    assert.equal((await foreground.innerText()).trim(), '#00FF00', 'picked foreground color is kept');
    await page.reload();
    await page.getByText('源码', { exact: true }).click();
    await editor.waitFor();
    await page.locator('.render-settings-title').click();
    assert.equal(await scale.inputValue(), '0.01', 'minimum scale persists after reload');
    assert.equal((await foreground.innerText()).trim(), '#00FF00', 'picked foreground color persists after reload');
    assert.equal(
        await page.locator('.source-preview-paper .render-cell svg path').first().getAttribute('stroke'),
        '#00ff00',
        'picked foreground color reaches the preview',
    );
    for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        const metrics = await page.locator('.render-settings').evaluate(panel => {
            const title = panel.querySelector('.render-settings-title');
            const local = panel.querySelector('.render-settings-local');
            const titleBox = title.getBoundingClientRect();
            const localBox = local.getBoundingClientRect();
            const headingBox = panel.querySelector('.render-settings-heading').getBoundingClientRect();
            return {
                offset: Math.abs((titleBox.top + titleBox.bottom) / 2 - (localBox.top + localBox.bottom) / 2),
                headingOffset: Math.abs(headingBox.top - localBox.top) + Math.abs(headingBox.bottom - localBox.bottom),
                labels: [...panel.querySelectorAll('.ui-label')].map(label => ({
                    display: getComputedStyle(label).display,
                    gap: parseFloat(getComputedStyle(label).gap),
                })),
            };
        });
        assert(metrics.offset < 1, `local storage hint is vertically centered at ${width}px: ${JSON.stringify(metrics)}`);
        assert(metrics.headingOffset < 1, 'heading and local hint share the same line box');
        assert(metrics.labels.every(label => ['inline-flex', 'flex'].includes(label.display) && label.gap >= 6));
    }
    assert.deepEqual(errors, []);
    console.log('PASS full source selection, adjacent cell highlight, scale 0.01 and picked color persistence, desktop/mobile settings alignment and spacing');
} finally {
    await browser.close();
}
