<?php
if (!in_array(PHP_SAPI,['cli','cli-server'],true)) exit;
return [
    'host'=>'127.0.0.1;port='.(int)getenv('TEST_MYSQL_PORT'),
    'database'=>getenv('TEST_DB'),
    'user'=>'root',
    'password'=>getenv('TEST_MYSQL_PASSWORD'),
    'origin'=>getenv('TEST_ORIGIN'),
    'setup'=>getenv('TEST_SETUP'),
];
