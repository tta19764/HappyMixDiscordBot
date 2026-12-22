import { Menu } from '@base-ui/react/menu';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { toast } from 'sonner';
import { setLanguage } from '@/api/generated';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { menuItem, menuLabel, menuPopup } from '@/components/menu';
import type { TextKey } from '@/lib/i18n';
import { type Language, languages, switchTexts } from '@/lib/i18n';
import { setTheme, type Theme, useTheme } from '@/lib/theme';
import { useText } from '@/lib/useText';
import { useServer } from './ServerContext';

const themes: { value: Theme; label: TextKey; icon: IconName }[] = [
  { value: 'system', label: 'Theme_System', icon: 'monitor' },
  { value: 'light', label: 'Theme_Light', icon: 'sun' },
  { value: 'dark', label: 'Theme_Dark', icon: 'moon' },
];

/** Changes the language here and, through the same cookie, on the current site. */
export function useLanguage() {
  const t = useText();
  const cache = useQueryClient();
  const { queries } = useServer();
  return useMutation({
    mutationFn: async (language: Language) => {
      await setLanguage({ body: { language }, throwOnError: true });
      await switchTexts(language);
      // Notices are written by the server.
      await cache.invalidateQueries({ queryKey: queries.notices.queryKey });
    },
    onError: (error) => toast.error(error.message || t('Error_Save')),
  });
}

/** The old site signs out with a form that carries its own antiforgery field. */
function signOut(token: string) {
  const form = document.createElement('form');
  form.method = 'post';
  form.action = '/logout';
  const field = document.createElement('input');
  field.type = 'hidden';
  field.name = '__RequestVerificationToken';
  field.value = token;
  form.append(field);
  document.body.append(form);
  form.submit();
}

/** Theme, language, the current site and signing out. */
export function AccountMenu({ trigger, side = 'top' }: { trigger: ReactElement; side?: 'top' | 'bottom' }) {
  const t = useText();
  const theme = useTheme();
  const language = useLanguage();
  const { server, session } = useServer();
  return (
    <Menu.Root>
      <Menu.Trigger render={trigger} />
      <Menu.Portal>
        <Menu.Positioner side={side} align="end" sideOffset={6} className="z-60">
          <Menu.Popup className={menuPopup}>
            <Menu.RadioGroup value={theme} onValueChange={setTheme}>
              <Menu.GroupLabel className={menuLabel}>{t('Theme')}</Menu.GroupLabel>
              {themes.map(({ value, label, icon }) => (
                <Menu.RadioItem key={value} value={value} className={menuItem} closeOnClick={false}>
                  <Icon name={icon} />
                  <span className="flex-1">{t(label)}</span>
                  <Menu.RadioItemIndicator render={<Icon name="check" className="size-4" />} />
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
            <Menu.Separator className="my-1.5 h-px bg-border" />
            <Menu.RadioGroup value={t.language} onValueChange={(value: Language) => language.mutate(value)}>
              <Menu.GroupLabel className={menuLabel}>{t('Language')}</Menu.GroupLabel>
              {Object.entries(languages).map(([code, name]) => (
                <Menu.RadioItem key={code} value={code} className={menuItem} closeOnClick={false} lang={code}>
                  <span className="flex-1">{name}</span>
                  <Menu.RadioItemIndicator render={<Icon name="check" className="size-4" />} />
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
            <Menu.Separator className="my-1.5 h-px bg-border" />
            <Menu.LinkItem href={`/home/${server.id}`} className={menuItem}>
              <Icon name="external" />
              {t('OldSite')}
            </Menu.LinkItem>
            <Menu.Item className={menuItem} onClick={() => signOut(session.csrfToken)}>
              <Icon name="logout" />
              {t('SignOut')}
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
