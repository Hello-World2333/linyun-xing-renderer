import { chromium } from '/home/linhui/.cache/pw-scratch/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(process.env.XING_TEST_URL ?? 'http://127.0.0.1:5173');
    const editor = page.getByRole('textbox', { name: '兴语 DSL 编辑器' });
    await editor.waitFor();
    for (const [prefix, expected] of [['wate', 'water'], ['lr', 'lr()']]) {
        await editor.fill(prefix);
        await page.keyboard.press('Control+End');
        await page.keyboard.press('Control+Space');
        await page.locator('.cm-tooltip-autocomplete').waitFor();
        await page.keyboard.press('Tab');
        assert.equal(await editor.innerText(), expected, 'Tab accepts the selected completion');
    }
    await editor.fill('water');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Home');
    await page.keyboard.press('Tab');
    assert.match(await editor.innerText(), /^ +water$/, 'Tab indents when completion is closed');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await editor.innerText(), 'water', 'Shift+Tab still removes indentation');
    await editor.fill('zzzzzzzz');
    await page.keyboard.press('Control+Space');
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.cm-tooltip-autocomplete').count(), 0);
    await page.keyboard.press('Tab');
    assert.match(await editor.innerText(), /^ +zzzzzzzz$/, 'Tab indents when no candidates match');
    assert.deepEqual(errors, []);
    console.log('PASS Tab accepts word/function completions; closed/empty completion indents; Shift+Tab unindents');
} finally {
    await browser.close();
}
