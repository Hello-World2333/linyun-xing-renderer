// Run: /home/linhui/.nvm/versions/node/v22.23.4/bin/node --test src/xing/renderSettings.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const modules = new Map();
function load(url) {
    const key = url.href;
    if (modules.has(key)) return modules.get(key);
    const source = stripTypeScriptTypes(readFileSync(url, 'utf8')).replace(
        /from\s+(['"])(\.\.?\/[^'"]+)\1/g,
        (_, quote, path) => `from ${JSON.stringify(load(new URL(`${path}.ts`, url)))}`,
    );
    const result = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
    modules.set(key, result);
    return result;
}
const { colorToHex, DEFAULT_RENDER_SETTINGS, normalizeRenderSettings } = await import(load(new URL('./renderSettings.ts', import.meta.url)));

// Minimal stand-in for the Ant Design picker value; its CSS string is rgb()/rgba().
const pickerColor = (hex, alpha = 1) => ({
    toHexString: () => alpha < 1 ? `${hex}${Math.round(alpha * 255).toString(16).padStart(2, '0')}` : hex,
});

test('picker colors convert to canonical six-digit hex', () => {
    assert.equal(colorToHex(pickerColor('#ccbfa4')), '#ccbfa4');
    assert.equal(colorToHex(pickerColor('#00FF00')), '#00FF00');
    assert.equal(colorToHex(pickerColor('#ccbfa4', 0.5)), '#ccbfa4');
    assert.equal(colorToHex({ toHexString: () => 'rgb(1, 2, 3)' }), null);
    assert.equal(colorToHex({ toHexString: () => { throw new Error('bad'); } }), null);
});

test('a picked color is accepted instead of falling back to defaults', () => {
    const next = normalizeRenderSettings({ ...DEFAULT_RENDER_SETTINGS, stroke: colorToHex(pickerColor('#ccbfa4')) });
    assert.equal(next.stroke, '#ccbfa4');
    const background = normalizeRenderSettings({ ...DEFAULT_RENDER_SETTINGS, background: colorToHex(pickerColor('#123456')) });
    assert.equal(background.background, '#123456');
});
