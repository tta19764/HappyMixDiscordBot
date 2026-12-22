import { Menu } from '@base-ui/react/menu';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { toast } from 'sonner';
import { setLanguage } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { menuItem, menuLabel, menuPopup } from '@/components/menu';
import { cn } from '@/lib/cn';
import { type Language, languages, switchTexts } from '@/lib/i18n';
import { postForm } from '@/lib/postForm';
import { type Scheme, schemes, setTheme, useTheme } from '@/lib/theme';
import { useText } from '@/lib/useText';
import { showOthersLooks, useOthersLooks } from '@/looks/worn';
import { editMyCard } from '@/people/PersonCard';
import { useServer } from './ServerContext';
import { ThemeSwatch } from './ThemeSwatch';

export const useSchemeName = () => {
  const t = useText();
  return (scheme: Scheme) =>
    t(scheme.name ? `Theme_${scheme.value}` : scheme.base === 'dark' ? 'Theme_Dark' : 'Theme_Light');
};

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
/** Theme, language, the current site and signing out. */
export function AccountMenu({ trigger, side = 'top' }: { trigger: ReactElement; side?: 'top' | 'bottom' }) {
  const t = useText();
  const theme = useTheme();
  const schemeName = useSchemeName();
  const language = useLanguage();
  const others = useOthersLooks();
  const { server, session } = useServer();
  return (
    <Menu.Root>
      <Menu.Trigger render={trigger} />
      <Menu.Portal>
        <Menu.Positioner side={side} align="end" sideOffset={6} className="z-60">
          <Menu.Popup
            className={cn(menuPopup, 'max-h-(--available-height) w-84 max-w-(--available-width) overflow-y-auto')}
          >
            <Menu.RadioGroup value={theme} onValueChange={setTheme}>
              <Menu.GroupLabel className={menuLabel}>{t('Theme')}</Menu.GroupLabel>
              <Menu.RadioItem value="system" className={menuItem} closeOnClick={false}>
                <Icon name="monitor" className="mx-2" />
                <span className="flex-1">{t('Theme_System')}</span>
                <Menu.RadioItemIndicator>
                  <Icon name="check" className="size-4" />
                </Menu.RadioItemIndicator>
              </Menu.RadioItem>
              {(['dark', 'light'] as const).map((base) => (
                <div key={base} role="presentation" className="mt-1.5 grid grid-cols-2 gap-1">
                  {schemes
                    .filter((scheme) => scheme.base === base)
                    .map((scheme) => (
                      <Menu.RadioItem
                        key={scheme.value}
                        value={scheme.value}
                        closeOnClick={false}
                        className={cn(
                          menuItem,
                          'min-w-0 gap-2 border border-transparent px-1.5 leading-tight data-checked:border-border-hover data-checked:bg-hover',
                        )}
                      >
                        <ThemeSwatch scheme={scheme} />
                        <span className="min-w-0 flex-1">{schemeName(scheme)}</span>
                      </Menu.RadioItem>
                    ))}
                </div>
              ))}
            </Menu.RadioGroup>
            <Menu.CheckboxItem
              checked={others}
              onCheckedChange={showOthersLooks}
              closeOnClick={false}
              className={cn(menuItem, 'mt-1.5')}
            >
              <Icon name="star" className="mx-2" />
              <span className="flex-1">
                {t('Looks_Others')}
                <span className="block text-caption text-text-subtle">{t('Looks_OthersHint')}</span>
              </span>
              <Menu.CheckboxItemIndicator>
                <Icon name="check" className="size-4" />
              </Menu.CheckboxItemIndicator>
            </Menu.CheckboxItem>
            <Menu.Separator className="my-1.5 h-px bg-border" />
            <Menu.RadioGroup value={t.language} onValueChange={(value: Language) => language.mutate(value)}>
              <Menu.GroupLabel className={menuLabel}>{t('Language')}</Menu.GroupLabel>
              {Object.entries(languages).map(([code, name]) => (
                <Menu.RadioItem key={code} value={code} className={menuItem} closeOnClick={false} lang={code}>
                  <span className="flex-1">{name}</span>
                  <Menu.RadioItemIndicator>
                    <Icon name="check" className="size-4" />
                  </Menu.RadioItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
            <Menu.Separator className="my-1.5 h-px bg-border" />
            <Menu.Item className={menuItem} onClick={editMyCard}>
              <Icon name="me" />
              {t('Card_Mine')}
            </Menu.Item>
            <Menu.LinkItem href={`/home/${server.id}`} className={menuItem}>
              <Icon name="external" />
              {t('OldSite')}
            </Menu.LinkItem>
            <Menu.Item className={menuItem} onClick={() => postForm('/logout', session.csrfToken)}>
              <Icon name="logout" />
              {t('SignOut')}
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
