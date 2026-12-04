# WRH Dashboard

Static dashboard (GitHub Pages) for the warehouse: SO Breakdown and Space Occupancy.
It reads two Google Sheets straight from Google, every 5 minutes and on Refresh.

## Sheet access

Both sheets are shared as **Anyone with the link can view**, and `config.js` points at their export links:
the WRH - Dashboard sheet as CSV (first tab, Source Transit) and CBM Project Warehouse as a whole Excel file.
The page reads them again every 5 minutes and on Refresh, so edits in the sheets show up by themselves.
If Source Transit stops being the first tab, add `&gid=<tab id>` to `soUrl`.

To try other links without editing: `index.html?so=<link 1>&space=<link 2>`.

## Files

- `index.html`: layout and styles
- `config.js`: the two sheet links
- `dash.js`: loads the sheets and redraws the page
- `loaders.js`: turns the sheets into rows (same rules as the "Piv Table" tab and the Space Occupancy pivot)
- `app.js`: counts, lists and cards
