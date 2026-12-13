import { Modal, Typography } from 'antd';
import changelog from '../../CHANGELOG.md?raw';
import { useT } from '../i18n';
import './Changelog.css';

// 日志只使用二级标题和无序列表；以纯文本渲染，避免 HTML 注入。
const entries = changelog.split(/^## /m).slice(1).map(section => {
    const [heading, ...lines] = section.trim().split('\n');
    const separator = heading.indexOf(' · ');
    return {
        time: heading.slice(0, separator),
        title: heading.slice(separator + 3),
        items: lines.filter(line => line.startsWith('- ')).map(line => line.slice(2)),
    };
});

export function Changelog({ open, onClose }: { open: boolean; onClose: () => void }) {
    const t = useT();
    return <Modal title={t('changelog.title')} open={open} onCancel={onClose} footer={null} width={720}>
        <div className="changelog">
            {entries.map(entry => <article key={`${entry.time}-${entry.title}`} className="changelog-entry">
                <Typography.Title level={4}>{entry.title}</Typography.Title>
                <Typography.Text type="secondary"><time dateTime={`${entry.time.replace(' ', 'T')}:00+08:00`}>{entry.time}</time></Typography.Text>
                <ul>{entry.items.map(item => <li key={item}>{item}</li>)}</ul>
            </article>)}
        </div>
    </Modal>;
}
