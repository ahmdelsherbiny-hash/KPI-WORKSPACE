# Google Spreadsheet Setup Guide

1. Upload `assets/Project_KPIs_Ranked (2).xlsx` to Google Drive and open it with **Google Sheets** (so `Sheet1` is in your spreadsheet).
2. In that Google Sheet, open **Extensions → Apps Script**.
3. Replace the default code with the contents of `google-apps-script/Code.gs`, then press **Save**.
4. Click **Deploy → New deployment**:
   - Select type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Click **Deploy** and authorize permissions.
5. Copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`):
   - Option A (permanent for all devices): paste it into `DEFAULT_APPS_SCRIPT_URL` in `src/config.ts` and deploy the site (Netlify / Vercel / GitHub Pages).
   - Option B (instant shareable link): paste the URL in Page 1's **Connect Google Sheet** panel, then click **Copy Shareable Link** (`?api=...`) and send that link to your manager.

The script automatically creates and maintains:
- `Sessions`: stores every saved KPI selection, exclusion, column order, and custom link map across devices.
- `Session_Tracking`: records `userName`, `startedAt`, `lastHeartbeatAt`, `endedAt`, `activeSeconds`, `idleSeconds`, `totalSeconds`, `status` (`active` / `idle` / `ended`), and `deviceInfo`.
