# WRH Dashboard

Static dashboard (GitHub Pages) for the warehouse: SO Breakdown and Space Occupancy.
It reads two Google Sheets straight from their "Publish to web" links, every 5 minutes and on Refresh.

## Set the sheet links

In Google Sheets: **File → Share → Publish to web**.

1. **WRH - Dashboard**: choose the tab **Source Transit**, format **Comma-separated values (.csv)**, Publish. Copy the link.
2. **CBM Project Warehouse**: choose **Entire document**, format **Microsoft Excel (.xlsx)**, Publish. Copy the link.

Put both links in `config.js` (`soUrl` and `spaceUrl`).
To try links without editing: `index.html?so=<link 1>&space=<link 2>`.

Anyone with a published link can read that sheet's data.

## Files

- `index.html`: layout and styles
- `config.js`: the two sheet links
- `dash.js`: loads the sheets and redraws the page
- `loaders.js`: turns the sheets into rows (same rules as the "Piv Table" tab and the Space Occupancy pivot)
- `app.js`: counts, lists and cards
