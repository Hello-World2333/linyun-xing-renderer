/** 导出和复制使用同一张 PNG，保留 SVG 的尺寸、背景和透明度。 */
export async function svgToPng(svg: string): Promise<Blob> {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    try {
        const image = new Image();
        await new Promise<void>((resolve, reject) => {
            image.onload = () => resolve();
            image.onerror = () => reject(new Error('无法生成图片，请重试'));
            image.src = url;
        });
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth || image.width;
        canvas.height = image.naturalHeight || image.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('当前浏览器无法生成 PNG');
        context.drawImage(image, 0, 0);
        return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
            if (blob) resolve(blob);
            else reject(new Error('PNG 生成失败，图片可能过大'));
        }, 'image/png'));
    } finally { URL.revokeObjectURL(url); }
}

export function copyPng(svg: string): Promise<void> {
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
        return Promise.reject(new Error('当前浏览器无法复制图片，请使用 HTTPS 或本机访问，或导出 PNG'));
    }
    // 在点击事件中立即调用 write，异步生成图片不会丢失 Safari 的用户手势。
    return navigator.clipboard.write([new ClipboardItem({ 'image/png': svgToPng(svg) })]);
}
