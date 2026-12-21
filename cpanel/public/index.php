<?php
declare(strict_types=1);
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: private, no-store');
try {
    require dirname(__DIR__) . '/sldm-private/app.php';
} catch (Throwable $e) {
    if (isset($db) && $db->inTransaction()) $db->rollBack();
    error_log('Kanban: '.get_class($e).' '.$e->getCode().' '.basename($e->getFile()).':'.$e->getLine());
    http_response_code(500);
    echo '{"error":{"code":"INTERNAL_ERROR","message":"Check the Kanban server configuration and PHP error log."}}';
}
