# Receipt Studio

Receipt Studio is a mobile-first invoice and bill of supply maker. The responsive website can also be installed from a supported mobile browser as a Progressive Web App. Its receipt and PDF use the reference's wide 2:1 page layout, grow with added rows and terms, and continue across PDF pages when needed.

## Run locally

From this folder, run:

```powershell
node server.js
```

Then open <http://localhost:4173>.

The PNG export uses the bundled `html2canvas` library. Invoice data, company profiles, signatures, and uploaded images stay in the current browser's local storage. Use **PNG** to download an image of the invoice or **Print / Save PDF** and choose **Save as PDF** in the print dialog.

To install on a phone, host the folder on an HTTPS website, open it in the mobile browser, and choose **Install app** or **Add to Home Screen**. The local server is only for previewing on this computer.

## Deploy to Cloudflare

The site is live at <https://receiptstudio.pages.dev> (Cloudflare Pages). To publish an update, first change `CACHE_NAME` in `sw.js` so returning visitors get the new files, then run:

```powershell
npm run deploy
```

This needs a signed-in Wrangler (`npx wrangler login`). Only the website files, copied into `deploy/`, are published.
