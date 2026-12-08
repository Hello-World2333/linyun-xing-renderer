import { chromium } from '/home/linhui/.cache/pw-scratch/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';

// Run against a production build: XING_PERF_URL=http://127.0.0.1:5188 node scripts/validate-performance.mjs
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1080 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(process.env.XING_PERF_URL ?? 'http://127.0.0.1:5173');
    await page.locator('.grid-add').first().waitFor();
    await page.waitForTimeout(2000);
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.evaluate(() => {
        window.perfTasks = [];
        new PerformanceObserver(list => window.perfTasks.push(...list.getEntries().map(entry => entry.duration))).observe({ type: 'longtask' });
    });
    const addCellMs = [];
    for (let i = 0; i < 12; i++) {
        addCellMs.push(await page.evaluate(async () => {
            const start = performance.now();
            document.querySelector('.grid-add').click();
            await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
            return performance.now() - start;
        }));
    }
    assert.equal(await page.locator('.grid-square').count(), 13);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ addCellMs, longTasks: await page.evaluate(() => window.perfTasks) }));
    // Save must flush on page exit even inside the debounce window.
    await page.evaluate(() => {
        document.querySelector('.grid-add').click();
    });
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await page.reload();
    await page.locator('.grid-square').first().waitFor();
    assert.equal(await page.locator('.grid-square').count(), 14, 'latest draft survives immediate page exit');
    const editor = page.getByRole('textbox', { name: '兴语 XCL 编辑器' });
    await editor.fill(Array.from({ length: 200 }, () => 'lr(head think)').join(' '));
    await page.getByText('源码', { exact: true }).first().click();
    await page.locator('.render-cell').last().waitFor({ state: 'attached' });
    assert.equal(await page.locator('.render-cell').count(), 200);
    const cursorMs = [];
    await editor.click();
    await page.keyboard.press('Control+Home');
    for (let i = 0; i < 10; i++) {
        const start = Date.now();
        await page.keyboard.press('ArrowRight');
        cursorMs.push(Date.now() - start);
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ sourceCells: 200, cursorMs, saveOnExit: 'PASS' }));
} finally { await browser.close(); }
