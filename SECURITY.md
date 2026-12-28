# Security and privacy

## Report a problem

Use the **Security** tab and **Report a vulnerability** to contact the maintainer privately. Include the affected commit, expected behavior and a minimal reproduction with synthetic data. Never put credentials, reset links, citizen photos or exact locations in a public issue.

## Running the application

- Use a dedicated database, unique credentials and a fresh JWT secret for each environment. Keep secrets on the server. Variables prefixed with `VITE_` can be included in the browser build.
- Keep demo mode off outside local development. Demo logins are public test fixtures. Never expose a demo database, Vite, MySQL or the media directory to the internet.
- Serve the site over HTTPS. Restrict trusted proxies and back up media and database records together. Test restoration before launch.
- Obtain consent for external processing. Check for faces, plates, voices and identifying details before sending evidence. Use synthetic data in bug reports.
- Rotate exposed credentials immediately. Removing a file from the latest commit does not remove earlier copies.

See the [deployment guide](DEPLOYMENT.md) and [pilot limitations](SETUP.md#local-security-and-deployment) before using real reports.
