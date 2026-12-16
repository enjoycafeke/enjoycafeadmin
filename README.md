# Enjoy Café operations

## 1. Publish the admin repository

Extract the admin ZIP into F:\. Keep F:\EnjoyCafeAdmin separate from F:\EnjoyCafe. Install Node 24 and Git. Run PUBLISH-ADMIN.cmd from the admin folder. It tests the app and pushes main to https://github.com/enjoycafeke/enjoycafeadmin.git using your own GitHub access. It does not force a push. If GitHub already has commits, reconcile those before publishing.

In Netlify, choose Import a Git repository, GitHub, enjoycafeke/enjoycafeadmin, main. Leave base blank. netlify.toml uses npm run build, public, and netlify/functions. The page is at the new site root. Pick a name and copy its exact HTTPS origin. Keep the deployment locked until you enable staff access.

## 2. Authorise staff

Create a Web application OAuth client in Google Cloud, under Google Auth Platform, Clients. Configure the consent screen and any required test users. Register the exact admin origin and https://enjoycafeke.netlify.app as authorised JavaScript origins, without paths or trailing slashes. Use the client ID only. No client secret is needed.

In the admin project's Netlify environment variables set GOOGLE_CLIENT_ID to that client ID and STAFF_EMAILS to the comma-separated authorised Google email addresses. Use Gmail or Google Workspace accounts. Set the Functions scope or all scopes and redeploy. MENU_ORIGIN defaults to https://enjoycafeke.netlify.app and only needs changing if the customer site moves. MPESA_INSTRUCTIONS is optional. Leave it blank for in-person payments. Never commit a private key or customer database.

Open the new site root. Confirm an authorised Google account sees Overview and a different account is rejected. Use a private browser to test. Every authorised person can see both branches and change orders and payments. Sign-in is checked server-side on every staff request. Google credentials stay in page memory and expire. Sign in again after reload or expiry. Remove departed staff from STAFF_EMAILS and redeploy. Retire old deployments if required.

## 3. Connect the customer site

Extract the separate menu connection ZIP into F:\. This replaces only the customer build script and frontend checks. From Windows Command Prompt run the following single line.

    cd /d F:\EnjoyCafe && npm run build && git add -- build-frontend.cjs frontend-test.cjs && git commit -m "Connect customer menu to Enjoy Cafe operations" && git push origin main

On the existing customer project only, set CAFE_ADMIN_URL in Netlify with Builds scope to the exact admin site HTTPS origin. Do not add /admin or /api. Redeploy the customer project. Without the variable it continues using the previous Forms build. With the variable, new orders go directly to the admin function, bypassing Forms. Do not expect the same order in both places. The dashboard starts empty. Existing Netlify Forms submissions, local SQLite data and previous staff keys are not migrated.

## 4. Before taking orders

Place a clearly labelled test pickup in Karen with a side, confirm the total in Orders and cancel it with a reason. In Haile test a delivery quote, guest acceptance via My orders and preparation. Verify totals and audit history. Never mark payment unless independently verified. Test real transactions in a separate staging site. For rollback, remove CAFE_ADMIN_URL and redeploy the menu. Check form detection and submissions if using Forms. Existing cloud orders remain in the admin site.

## Operation and limits

Use the dashboard to quote delivery, set kitchen priority, assign staff, dispatch and confirm handoff. Record payment only after checking actual funds. The app records M-PESA references and manual confirmations. It does not initiate payments, issue refunds, notify riders or send SMS. Recent order tracking relies on a private token in the customer's browser. Ratings use Google. Staff activity records use the authenticated email.

Data lives in a site-wide Netlify Blobs store on the admin project. Keep this site and its data intact during redeploys. The small-site design uses conditional writes for shared order records. It retains the latest 5,000 events up to 90 days and loads the full order and review collections into the dashboard. Plan backups, retention, quota monitoring and migration to a transactional database before high-volume use. Request throttling is per warm function instance. Configure edge abuse controls before broad public promotion. Anonymous customer orders require staff confirmation. Restrict repository and deployment access. Use trusted production builds only. Preview deployments must not run untrusted code against production data.

Menu IDs, names and prices are copied into lib/catalog.mjs. Update this file alongside the frontend menus whenever pricing or availability changes. The API recalculates totals and rejects mismatches.
