# SLDM Kanban · Node deployment

Upload the contents of this package as a **private Node.js application**. Keep the entire app outside any public static directory. Only the Node process should serve requests. Static hosting alone cannot run the API, login or database.

1. Choose Node.js 24 and one running instance. Mount a persistent writable local disk outside the release folder, for example `/data`. The application needs permission to write SQLite and its WAL files there.
2. In the extracted folder run `npm ci --omit=dev` on the host. The frontend is compiled. No frontend build is needed. SQLite comes with Node.js.
3. Configure the environment values below in your hosting dashboard. Terminate HTTPS at the hosting proxy. Forward the public origin intact. Do not cache `/api/*` or `/auth/*`. Use the platform port if supplied.
4. Start with `npm start` or choose `server.js` as the Node startup file. The server applies database migrations automatically. Check `/api/health` and verify that the browser shows the first administrator form.
5. Open the site over HTTPS. Enter the private setup key, choose your email and set a password with at least 15 characters. Remove the setup key from the host after successful registration. It cannot enroll a second administrator. Restart and verify login and data persistence.
6. Open People, add staff and share each code privately. Each person chooses their password within 30 minutes. The app sends no email. Create a second trusted administrator. All members can see all projects.

| Variable | Value |
| --- | --- |
| APP_ORIGIN | Your exact HTTPS origin, for example `https://board.example.org` without a trailing slash |
| SQLITE_DB_PATH | Absolute persistent file path such as `/data/kanban.db` |
| PASSWORD_SETUP_KEY | On first launch only, a random secret generated privately with the command below |
| HOST | `0.0.0.0` inside a private hosting container, or `127.0.0.1` behind a same-machine proxy |
| PORT | Host-provided port, default 8787 |

Generate the first setup code on a trusted computer and keep it private.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

The included entry point selects password sign-in and disables development login. Do not copy development databases or the first setup text file to the host.

## Operations

For backup jobs, set `BACKUP_DIR` to a separate private persistent directory and `BACKUP_KEY_HEX` to another independently generated random 32-byte key encoded as 64 hex characters. Keep a protected copy of that key. Run `npm run ops:backup` nightly after admin setup and before each upgrade. Store a separate off-host copy. Verify a restore with `npm run ops:recover -- /secure/backup.sldm /recovery/new.db`. Never overwrite a live database. For monitoring set `ENVIRONMENT=production` and use `npm run ops:monitor`. See PASSWORDS.md for access recovery.
