# Local preview

Runs the real `framer-code/SundaySchool` page in a browser with Framer, sign-in and Supabase stubbed out.
New GENESIS assets load from this repo's `genesis/` folder instead of jsDelivr.

    cd tools/preview && npm install && npm run build
    cd ../.. && python3 -m http.server 5173
    open http://localhost:5173/tools/preview/            # signed in
    open http://localhost:5173/tools/preview/?out        # sign-in card
