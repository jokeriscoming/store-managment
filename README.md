# Parts Catalog (free hosting version)

Website files are hosted free on **GitHub Pages**. Your **Google Sheet** is the database.
A small **Google Apps Script** acts as the secure API between them (PIN protected).

```
Phone / PC  ->  GitHub Pages (index.html)  ->  Apps Script API (Code.gs)  ->  Google Sheet
```

Files: `index.html` (the app), `config.js` (your 2 settings), `Code.gs` (goes in Google, NOT on GitHub),
`manifest.webmanifest` / `sw.js` / `icon*` (installable app on Android).

---

## Step 1 - Google Sheet + API (5 minutes)

1. Go to https://sheets.new and name it **Parts Store Database**.
2. Menu **Extensions > Apps Script**. Delete everything in `Code.gs` and paste the contents of this folder's **Code.gs**.
3. At the top of that file change **`STAFF_PIN`** from `2468` to your own PIN (6+ characters is better) and set `STORE_NAME`.
4. Click **Save**, choose the function **`setup`** in the dropdown, click **Run**, and approve the permission prompts
   (Advanced > Go to project > Allow). A `Parts` tab appears with headers and 4 sample parts.
   - Already have your own list? Paste it into the `Parts` tab under the same 9 headers
     (`OEM_Code, Aftermarket_Codes, Part_Name, Category, Chassis_Code, Engine_Code, Shelf_Bin, Stock_Qty, Blueprint_Image_URL`) and delete the 4 sample rows.
5. **Deploy > New deployment** > gear icon > **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**   (the PIN is what protects your data)
6. Click **Deploy**, copy the **Web app URL** (ends in `/exec`).

> Whenever you change Code.gs later: Deploy > **Manage deployments** > pencil > Version: **New version** > Deploy. The URL stays the same.

## Step 2 - Put the URL in the website

Open **config.js**, paste the URL as `API_URL`, and set `STORE_NAME`.

## Step 3 - Publish on GitHub Pages (free)

1. Create a free account at https://github.com and click **New repository** (name it e.g. `parts`).
   - Public is required for free Pages on a free account. That is fine: the repo only contains the page, not your data or PIN.
2. Click **uploading an existing file**, drag in **all files from this folder except `Code.gs`**, and **Commit changes**.
3. Repo **Settings > Pages > Build and deployment**: Source = **Deploy from a branch**, Branch = **main**, folder **/ (root)** > Save.
4. After ~1 minute your site is live at `https://YOUR-USERNAME.github.io/parts/`.

Other free options work the same way (drag the same files): **Cloudflare Pages**, **Netlify**, **GitLab Pages**.

## Step 4 - Install on Android

Open the site in Chrome > menu **(...) > Add to Home screen / Install app**. Sign in once with your PIN; the phone remembers it
(use **Lock this device** at the bottom of the page to forget it).

---

## Blueprint images

1. Upload the diagram image to Google Drive.
2. Right-click > **Share > General access: Anyone with the link (Viewer)**.
3. Paste the link in the part's **Blueprint Image** field. It is converted to a viewable image automatically.

## Good to know

- **The PIN protects your data**, not the web address. Pick a PIN that is hard to guess. After 15 wrong tries the system locks
  logins for 15 minutes (so a long PIN matters).
- Stock +/- and edits write straight into the Google Sheet, so editing in the sheet also works; press the refresh button in the app to see it.
- Order list is stored on each device (browser) until cleared.
- Free Google limits are far above what a shop needs, but each action takes ~1 second (Apps Script speed).
