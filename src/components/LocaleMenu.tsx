import { Button, Dropdown } from 'antd';
import { GlobalOutlined } from '@ant-design/icons';
import { useI18n, type Locale } from '../i18n';

/** 右上角语言切换：默认中文，选择结果记在本机。 */
export function LocaleMenu() {
    const { locale, setLocale, t } = useI18n();
    return (
        <Dropdown
            trigger={['click']}
            placement="bottomRight"
            menu={{
                selectable: true,
                selectedKeys: [locale],
                items: [
                    { key: 'zh', label: t('app.locale.zh') },
                    { key: 'en', label: t('app.locale.en') },
                ],
                onClick: ({ key }) => setLocale(key as Locale),
            }}
        >
            <Button icon={<GlobalOutlined />} aria-label={t('app.locale.menuTitle')} title={t('app.locale.menuTitle')} />
        </Dropdown>
    );
}
