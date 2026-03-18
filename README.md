# SAM.gov Get Opportunities Dashboard

This app is a React dashboard for the SAM.gov Get Opportunities Public API. It gives you a single place to:

- search contract opportunities and award notices
- filter by date, agency, solicitation, notice type, NAICS, set-aside, location, and more
- review the current page of matches with summary metrics
- open a detailed panel for awards, contacts, attachments, and SAM.gov links

## Requirements

- A SAM.gov public API key
- A posted date range. SAM.gov requires both `postedFrom` and `postedTo` and limits the range to one year.

Official API documentation: https://open.gsa.gov/api/get-opportunities-public-api/

## Scripts

### `npm start`

Starts the development server on `http://localhost:3000`.

### `npm test`

Runs the React Testing Library smoke test.

### `npm run build`

Builds the production bundle.

## Optional API base URL override

By default the dashboard requests data from:

`https://api.sam.gov/opportunities/v2/search`

If your browser cannot call SAM.gov directly, you can point the app at a proxy you control:

```powershell
$env:REACT_APP_SAM_API_BASE_URL="https://your-proxy.example.com"
npm start
```

The dashboard will then request:

`https://your-proxy.example.com/opportunities/v2/search`

## Notes

- The API key is stored in browser local storage so you do not need to re-enter it on refresh.
- Description links returned by SAM.gov require the API key appended to the URL; the app handles that for the detail view.
