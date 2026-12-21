<?php
if (PHP_SAPI !== 'cli') exit;
$config = require __DIR__.'/test-config.php';
$name = $config['database'];
if (!preg_match('/^sldm_test_[a-f0-9]{24}$/D',$name)) exit(1);
$db = new PDO('mysql:host='.$config['host'].';charset=utf8mb4',$config['user'],$config['password']);
if ($argv[1]==='create') {
    $db->exec("CREATE DATABASE $name CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $db->exec("USE $name");
    $db->exec(file_get_contents('dist-cpanel/schema.sql'));
} elseif ($argv[1]==='drop') {
    $db->exec("DROP DATABASE $name");
} else exit(1);
