import { chromium } from '/home/linhui/.cache/pw-scratch/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';

// XING_PERF_URL=http://127.0.0.1:5189 node scripts/validate-editor-input.mjs
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
try {
    for (const mobile of [false, true]) {
        const context = await browser.newContext({
            viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
            isMobile: mobile, hasTouch: mobile,
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(process.env.XING_PERF_URL ?? 'http://127.0.0.1:5173');
        const editor = page.locator('.cm-content');
        await editor.waitFor();
        await page.waitForTimeout(1500);
        await page.getByText('源码', { exact: true }).click();
        await page.evaluate(() => { window.editorElement = document.querySelector('.cm-content'); });

        const persisted = await page.evaluate(async () => {
            const content = document.querySelector('.cm-content');
            content.focus();
            getSelection().selectAllChildren(content);
            document.execCommand('insertText', false, 'water');
            // Let CM observe the native DOM mutation, before the 120ms draft publication.
            await new Promise(resolve => setTimeout(resolve, 0));
            window.dispatchEvent(new Event('pagehide'));
            // Read synchronously after pagehide: a later render must not mask stale storage.
            return JSON.parse(localStorage.getItem('linyun-xing-renderer.messages.v1') ?? '[]').map(item => item.dsl);
        });
        assert.ok(persisted.includes('water'), JSON.stringify({ mobile, persisted }));
        await editor.click();
        await page.keyboard.press('Control+End');
        await page.keyboard.type('  water');
        await page.keyboard.press('Shift+Alt+f');
        await page.waitForTimeout(300);
        assert.equal(await editor.innerText(), 'water water');

        await page.keyboard.press('Control+End');
        await page.keyboard.type(' unknown_word');
        await page.waitForTimeout(350);
        assert.ok(await page.locator('.dsl-problem').count() > 0);
        await page.keyboard.press('Control+z');
        await page.waitForTimeout(300);
        assert.equal(await editor.innerText(), 'water water');
        await page.getByText('编辑', { exact: true }).first().click();
        assert.equal(await page.evaluate(() => window.editorElement === document.querySelector('.cm-content')), true);
        await page.getByText('源码', { exact: true }).click();
        const metrics = await page.evaluate(() => ({
            font: getComputedStyle(document.querySelector('.cm-content')).fontSize,
            drawn: !!document.querySelector('.cm-selectionLayer'),
        }));
        if (mobile) {
            assert.equal(metrics.font, '16px');
            assert.equal(metrics.drawn, false);
        }
        assert.deepEqual(errors, []);
        console.log(JSON.stringify({ mobile, persisted, metrics, errors }));
        await context.close();
    }
} finally { await browser.close(); }
