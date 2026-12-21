/** Google's sign-in for the backup in Google Drive, from the app's side (AvenDriveModule.kt). */
import { requireNativeModule } from 'expo-modules-core';

export const drive = requireNativeModule<{
  device(): string;
  /** a pass for the files Aven makes; `ask` may open Google's window (only from a tap) */
  token(ask: boolean, account: string | null): Promise<string>;
  clearToken(token: string): Promise<null>;
}>('AvenDrive');
