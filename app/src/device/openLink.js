// Open a website inside the app: on the Android app it slides up in an in-app browser
// (close it to come straight back); on the web it opens in a new tab.
import { Capacitor } from '@capacitor/core';

export async function openInApp(url) {
  if (Capacitor.isNativePlatform()) {
    try {
      const { Browser } = await import('@capacitor/browser');
      await Browser.open({ url, presentationStyle: 'popover' });
      return;
    } catch {
      /* fall back to the system browser below */
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
