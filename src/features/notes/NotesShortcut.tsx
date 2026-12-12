import { useEffect } from 'react';
import { useHistory } from 'react-router-dom';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import type { NotesLocationState } from './NotesPage';
import { isNotesShortcut, notesShortcutTarget } from './shortcutUrl';

/**
 * The Android home-screen shortcut: opens today's note with the cursor in it, whether the app was closed (launch
 * link) or in the background (link opened). App lock, which sits above the router, still covers it first.
 */
export default function NotesShortcut() {
  const history = useHistory<NotesLocationState>();
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const open = (url: string | undefined) => {
      if (isNotesShortcut(url)) history.push(notesShortcutTarget(new Date()));
    };
    void CapApp.getLaunchUrl().then((r) => open(r?.url));
    const sub = CapApp.addListener('appUrlOpen', (e) => open(e.url));
    return () => void sub.then((s) => s.remove());
  }, [history]);
  return null;
}
