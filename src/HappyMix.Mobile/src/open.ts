import { router } from 'expo-router';
import { readLink } from './links';
import { visit } from './pictures';
import { useSettings } from './session';

/** Opens an address of the site: on its own screen, or in the browser when only the site has the page. */
export function useOpen() {
  const { site } = useSettings();
  return (url: string) => {
    const { screen } = readLink(url);
    if (screen) router.push(screen);
    else visit(new URL(url, site).href);
  };
}
