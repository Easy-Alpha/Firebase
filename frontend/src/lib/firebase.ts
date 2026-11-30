import { getApps, initializeApp } from "firebase/app"
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
} from "firebase/app-check"

const firebaseConfig = {
  apiKey: "AIzaSyD5meB9z9ksZo0viKI1v9XmPs_Jicsxb9I",
  authDomain: "easyalpha-29d91.firebaseapp.com",
  projectId: "easyalpha-29d91",
  storageBucket: "easyalpha-29d91.firebasestorage.app",
  messagingSenderId: "618268499237",
  appId: "1:618268499237:web:aca73ce89e83d139270ecc",
}

const firebaseApp = getApps()[0] ?? initializeApp(firebaseConfig)
const recaptchaEnterpriseKey = import.meta.env
  .VITE_FIREBASE_RECAPTCHA_ENTERPRISE_KEY as string | undefined

if (import.meta.env.DEV) {
  const debugToken = import.meta.env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN
  window.FIREBASE_APPCHECK_DEBUG_TOKEN =
    debugToken && debugToken !== "true" ? debugToken : true
}

if (!recaptchaEnterpriseKey) {
  throw new Error(
    "VITE_FIREBASE_RECAPTCHA_ENTERPRISE_KEY must be configured before using Firebase AI Logic."
  )
}

export const firebaseAppCheck = initializeAppCheck(firebaseApp, {
  provider: new ReCaptchaEnterpriseProvider(recaptchaEnterpriseKey),
  isTokenAutoRefreshEnabled: true,
})

export { firebaseApp }
