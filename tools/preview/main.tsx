// Local preview entry: fake Supabase (signed in unless ?out), then the real page.
import * as React from "react"
import { createRoot } from "react-dom/client"
import SundaySchool from "../../framer-code/SundaySchool/SundaySchool.tsx"

const signedIn = !new URLSearchParams(location.search).has("out")
;(window as any).supabase = {
  auth: {
    getSession: async () => ({ data: { session: signedIn ? { user: { id: "preview" } } : null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signInWithOtp: async () => ({ error: null }),
  },
  from: () => ({ insert: (row: any) => (console.debug("[track]", row.event, row.detail), Promise.resolve({})) }),
}
createRoot(document.getElementById("root")!).render(<SundaySchool />)
