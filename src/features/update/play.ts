import { Capacitor } from '@capacitor/core';
import { AppUpdate } from '@capawesome/capacitor-app-update';

/** Only the Android app comes from Google Play. */
export const updatesSupported = Capacitor.getPlatform() === 'android';

export const fetchPlayInfo = () => AppUpdate.getAppUpdateInfo();

/** Opens Budgy's page in the store. */
export const openStorePage = () => AppUpdate.openAppStore();
