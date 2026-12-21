# Email and password access

Use the Node.js app with SQLite for self-managed sign-in. No Google account, mail service or paid identity service is involved. Email is a username. The administrator is responsible for checking who receives each code. The alternative Workers and D1 deployment still uses Google.

## Local PC

From the project folder run `npm ci` once, then `npm run local`. Open `http://127.0.0.1:18878`. For a new database, copy the code from `data/local-password/First setup.txt`. It disappears after enrollment. The separate Windows shortcut uses its own folder for the same files. When using the shortcut, keep using it for the same database.

## First start on a host

1. Use a new, empty SQLite file on a persistent volume. Keep the database separate from any previous demonstration or Google workspace. Existing accounts are never automatically converted.
2. Set `AUTH_MODE=password`, `ENABLE_DEV_AUTH=false` and the exact `APP_ORIGIN`. Use HTTPS on a host. Local testing may use `http://127.0.0.1:18878` with `HOST=127.0.0.1` and `ENVIRONMENT=development`. Set `PORT` to match. Set `SQLITE_DB_PATH` to the private file path.
3. Before first launch, generate a random 32-byte setup key in the hosting secret manager and inject it as `PASSWORD_SETUP_KEY`. Do not commit this key. The local Windows launcher handles this step automatically.
4. Run `npm ci`, `npm run build` and `npm start` on hosted Node. For loopback testing with the built client, use `node src/server/node-server.js` without the production flag. The first administrator enters their email, setup key and a password of at least 15 characters. The key works only while the workspace is empty. Remove the key from hosting once setup succeeds.
5. Open People and invite a second administrator. Confirm both can sign in and recover one another's access before storing business data. If the only admin loses access, use the host-side recovery command below.

## Daily use

- In **People → Add Staff Member**, enter the employee name, email and role. Share their one-time code privately after confirming identity. The app sends no email. Codes expire in 30 minutes.
- The employee opens the board, selects **Use a setup or reset code** and sets their own password. For local role testing, open a private browser window for the employee. Separate tabs share cookies.
- Use **Change password** in the sidebar to change your own password. This signs out all sessions. For another account, **People → Issue code** replaces any previous code. Redeeming it replaces the password and revokes all sessions. Deactivate a person immediately to suspend access.
- Store passwords in a password manager. Use `npm run ops:backup` for encrypted backups. Login codes and sessions stay out of backups. Restoring a backup restores the password verifiers from that point in time. Reissue any codes and rotate passwords changed since that backup.

## Recovery for a sole administrator

From the protected Node host, set `SQLITE_DB_PATH` to the password workspace. Run `node scripts/admin-recovery.js your-admin-email` in a private terminal. The command works only with an existing active password administrator and prints a short-lived reset code. Redeem it on the sign-in page. The tool cannot create or promote accounts. Limit server and database access to trusted operators.
