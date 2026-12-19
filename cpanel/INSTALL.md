# SLDM Kanban for cPanel

This release is for **https://kanban.paintingbydesignsydney.com.au** at the root of the subdomain. It starts with an empty workspace. The Node and SQLite release uses a separate database. No local accounts or tasks are copied.

## Before upload

Confirm PHP 8.2 or later with PDO MySQL and mbstring, MySQL 8, HTTPS, Apache 2.4 with rewrite support, and permission for PHP to read a private folder above the document root. PHP 8.3 and MySQL 8.0 are the tested versions. MariaDB has not been tested. If the provider restricts these features, check with support first. No terminal, Composer, Node.js or mail service is needed on the host.

1. Under **Domains**, find the document root for the Kanban subdomain. Verify that it is separate from the main website. Back up its current files, including any existing .htaccess, and any existing database. Leave the main website alone.
2. Open **Database Wizard** or **MySQL Database Wizard**. Create a new empty database and a dedicated user with a unique password. Assign that user SELECT, INSERT, UPDATE and DELETE on this database only. Record both full names including the account prefix. Use the cPanel account in phpMyAdmin for the schema import.
3. In **phpMyAdmin**, select the new database. Use **Import** to load `schema.sql` from the unzipped package on your PC. Verify seven tables. Import only once. No accounts are seeded.
4. In **File Manager** enable **Settings → Show Hidden Files**. Upload the ZIP to a new private staging folder outside all public document roots and extract it there. Never upload the complete ZIP, private folder, database export, setup code or database credentials into a web directory.
5. Move `sldm-private` to your account home, for example `/home/USERNAME/sldm-private`. Inside it, copy `config.example.php` to `config.php`. Set the database name, user, password, and host (usually localhost). Use a password manager to generate a separate random 48-character alphanumeric value for `setup`. Keep both values secret. In a PHP single-quoted string escape backslashes and single quotes. Limit access to the private files to your account and PHP.
6. The default `public/index.php` looks for `sldm-private` beside the document root. If your subdomain root is `/home/USERNAME/public_html/kanban`, edit the require line in the staged `public/index.php` to read `require '/home/USERNAME/sldm-private/app.php';` with the actual absolute path from File Manager. Keep private files outside public_html. If the host limits PHP to the document root, ask support to permit the private path.
7. Move any previous Kanban Node release, configuration and backup files out of the subdomain web directory. Copy **only the contents** of `public` into that directory. It should directly contain `index.html`, `index.php`, `.htaccess` and `assets/`. Preserve any host-managed PHP handler lines when combining .htaccess files. Do not enable directory listings.
8. Visit https://kanban.paintingbydesignsydney.com.au/api/health over HTTPS. Expect JSON containing `"status":"ok"`. Open the homepage and enter your email, setup secret and a new password of at least 15 characters. Immediately clear the `setup` value in config.php. Sign out and sign back in.
9. In **People → Add Staff Member**, share the one-time code privately. It expires in 30 minutes. Test the employee account in a private browser window. Create a second trusted administrator for access recovery. All active staff can view the whole board.

## Troubleshooting and maintenance

- 403 on the homepage usually means the wrong document root, access permissions or a missing index. Check cPanel Errors before changing permissions. Never use 777.
- 404 or HTML from /api/health means the rewrite rules were not applied. Check .htaccess and ask the host whether mod_rewrite and AllowOverride are enabled.
- 500 means check PHP errors, private folder path, database user and schema. Keep PHP error display off. If updates or login requests return 403, confirm the exact HTTPS origin and ask the host to check the relevant Apache or ModSecurity log entry. Do not disable protections globally.
- The HTTPS redirect targets this subdomain. A proxy that terminates TLS before Apache may need a provider-managed redirect instead. If changing domains update both .htaccess and config.php.
- Use regular cPanel database backups and test restores in a separate private database. Protect backups as credentials. After restoring a backup, clear the sessions and attempts tables and clear codeHash and codeExpires in people before reopening access. Never reimport schema.sql over a live board. Retain a private backup of config.php.
- To recover a staff login, an active administrator can issue a new code in People. For a lost sole administrator account, a trusted database administrator must help recover access. The initial setup secret cannot reset an existing account.

cPanel references include [Database Wizard](https://docs.cpanel.net/cpanel/databases/database-wizard/), [File Manager](https://docs.cpanel.net/cpanel/files/file-manager/), [phpMyAdmin](https://docs.cpanel.net/cpanel/databases/phpmyadmin/).
