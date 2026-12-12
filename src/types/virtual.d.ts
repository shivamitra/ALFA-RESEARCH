declare module 'virtual:alfa-firebase-applet-fallback' {
  export interface VirtualAppletFirebaseConfig {
    apiKey?: string;
    authDomain?: string;
    projectId?: string;
    storageBucket?: string;
    messagingSenderId?: string;
    appId?: string;
    firestoreDatabaseId?: string;
    measurementId?: string;
  }

  export const ALLOW_LEGACY_APPLET_FALLBACK: boolean;
  export const LEGACY_APPLET_FIREBASE_CONFIG: VirtualAppletFirebaseConfig;
}
