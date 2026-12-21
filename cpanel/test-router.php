<?php
// Only used with the loopback PHP development server.
if (PHP_SAPI !== 'cli-server') exit;
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (preg_match('~^/(api|auth)(/|$)~', $path)) require $_SERVER['DOCUMENT_ROOT'].'/index.php';
elseif (str_starts_with($path, '/assets/')) return false;
else {
    header('Content-Type: text/html');
    readfile($_SERVER['DOCUMENT_ROOT'].'/index.html');
}
