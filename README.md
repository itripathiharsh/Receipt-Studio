# Receipt Studio

Receipt Studio is a mobile-first invoice and bill of supply maker. The responsive website can also be installed from a supported mobile browser as a Progressive Web App. Its receipt and PDF use the reference's wide 2:1 page layout, grow with added rows and terms, and continue across PDF pages when needed.

## Run locally

From this folder, run:

```powershell
node server.js
```

Then open <http://localhost:4173>.

There are no third-party dependencies. Invoice data and uploaded images stay in the current browser's local storage. Use **Print / Save PDF** and choose **Save as PDF** in the print dialog.

To install on a phone, host the folder on an HTTPS website, open it in the mobile browser, and choose **Install app** or **Add to Home Screen**. The local server is only for previewing on this computer.
