<?php
declare(strict_types=1);
if (!defined('SLDM_PREVIEW')) exit;

function unavailable(string $message): never {
    http_response_code(503);
    echo json_encode(['error'=>['code'=>'HOST_SETUP','message'=>$message]]);
    exit;
}
function previewHome(): string {
    // Derive the account home from the installed path, never from request headers.
    if (PHP_SAPI === 'cli-server') return dirname(__DIR__,2);
    if (!preg_match('~^(/home[0-9]*/[a-zA-Z0-9_-]+)/~D', __DIR__, $match)) {
        unavailable('Kanban could not locate a private cPanel home directory.');
    }
    return $match[1];
}
function previewDatabase(): PDO {
    if (!class_exists('PDO') || !in_array('sqlite',PDO::getAvailableDrivers(),true)) {
        unavailable('This test needs the PHP extension pdo_sqlite. Check Select PHP Version in cPanel.');
    }
    if (!function_exists('mb_strlen')) unavailable('This test needs the PHP extension mbstring.');
    $dir = previewHome().'/.sldm-kanban-preview';
    umask(0077);
    if (is_link($dir) || (!is_dir($dir) && !@mkdir($dir,0700) && !is_dir($dir)) ||
        !is_writable($dir) || is_link($dir.'/board.sqlite')) {
        unavailable('PHP cannot write private test data outside the website folder.');
    }
    $db = new PDO('sqlite:'.$dir.'/board.sqlite', null, null, [
        PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,
    ]);
    $db->exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');
    if ((int)$db->query('PRAGMA user_version')->fetchColumn()===0) {
        $db->exec('BEGIN IMMEDIATE');
        try {
            if ((int)$db->query('PRAGMA user_version')->fetchColumn()===0) {
                $db->exec(require __DIR__.'/schema.php');
                $db->exec('PRAGMA user_version=1');
            }
            $db->exec('COMMIT');
        } catch (Throwable $error) {
            $db->exec('ROLLBACK');
            throw $error;
        }
    }
    $db->sqliteCreateFunction('UTC_DATE',fn()=>gmdate('Y-m-d'),0);
    $db->sqliteCreateFunction('LOCATE',fn($needle,$text)=>mb_stripos($text,$needle)===false?0:1,2);
    $db->sqliteCreateFunction('has_label',function ($labels,$label) {
        foreach (json_decode($labels,true) as $value) {
            if (mb_strtolower($value)===mb_strtolower($label)) return 1;
        }
        return 0;
    },2);
    return $db;
}
return [
    'origin'=>PHP_SAPI==='cli-server' ? getenv('TEST_ORIGIN') : 'https://kanban.paintingbydesignsydney.com.au',
    'setupDigest'=>'__FIRST_ADMIN_DIGEST__',
];
