<?php
declare(strict_types=1);
date_default_timezone_set('UTC');
$config = require __DIR__.'/config.php';
$origin = $config['origin'];
$local = PHP_SAPI === 'cli-server' && str_starts_with($origin, 'http://127.0.0.1:');
if (!$local && !str_starts_with($origin, 'https://')) throw new RuntimeException();
$preview = defined('SLDM_PREVIEW');
$db = $preview ? previewDatabase() : new PDO("mysql:host={$config['host']};dbname={$config['database']};charset=utf8mb4",
    $config['user'], $config['password'], [
        PDO::ATTR_EMULATE_PREPARES => false, PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);

function sql(string $query, array $params = []): PDOStatement {
    global $db;
    $stmt = $db->prepare($query);
    $stmt->execute($params);
    return $stmt;
}
function one(string $query, array $params = []): ?array {
    return sql($query, $params)->fetch() ?: null;
}
function respond(array $data, int $status = 200): never {
    global $db;
    $json = json_encode($data, JSON_THROW_ON_ERROR);
    if ($db->inTransaction()) $db->commit();
    http_response_code($status);
    echo $json;
    exit;
}
function fail(string $message, int $status = 400, string $code = 'VALIDATION_ERROR', ?array $details = null): never {
    global $db;
    if ($db->inTransaction()) $db->rollBack();
    respond(['error'=>compact('code','message','details')], $status);
}
function missing(): never { fail('Not found.', 404, 'NOT_FOUND'); }
function denied(): never { fail('Access denied.', 403, 'FORBIDDEN'); }
function token(): string { return bin2hex(random_bytes(24)); }
function digest(string $s): string { return hash('sha256', $s); }
function stamp(): string { return (new DateTimeImmutable())->format('Y-m-d\TH:i:s.u\Z'); }
function field(mixed $v, int $max, bool $required = true): string {
    if (!$required && $v === null) return '';
    if (!is_string($v) || mb_strlen($v) > $max || ($required && trim($v) === '')) fail('Check the text and field length.');
    return trim($v);
}
function choice(mixed $v, array $options): mixed {
    if (!in_array($v, $options, true)) fail('Invalid selection.');
    return $v;
}
function email(mixed $v): string {
    $mail = strtolower(field($v, 254));
    if (!filter_var($mail, FILTER_VALIDATE_EMAIL)) fail('Enter a valid email address.');
    return $mail;
}
function admin(): void {
    global $actor;
    if ($actor['role'] !== 'admin') denied();
}
function lockWorkspace(): void {
    global $db;
    $db->beginTransaction();
    // Serialize membership, project and task mutations, including first enrollment.
    if (defined('SLDM_PREVIEW')) {
        // Acquire SQLite's writer lock before the first read.
        $db->exec('UPDATE workspace SET id=id WHERE id=1');
        return;
    }
    if (!one('SELECT id FROM workspace WHERE id=1 FOR UPDATE')) throw new RuntimeException();
}
function checkRevision(array $row): void {
    global $body;
    if (($body['expectedUpdatedAt'] ?? null) !== $row['updatedAt']) {
        fail('Updated elsewhere. Reload and try again.', 409, 'VERSION_CONFLICT');
    }
}
$method = $_SERVER['REQUEST_METHOD'];
$path = rtrim(explode('?', $_SERVER['REQUEST_URI'], 2)[0], '/');
$write = $method !== 'GET';
$body = [];
if ($write) {
    if (($_SERVER['HTTP_ORIGIN'] ?? '') !== $origin ||
        ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'SLDMKanbanHttpClient') denied();
    if (!in_array($method, ['POST','PATCH'], true)) missing();
    $raw = file_get_contents('php://input', false, null, 0, 65537);
    if (strlen($raw) > 65536) fail('Request too large.', 413);
    $body = $raw === '' ? [] : json_decode($raw, true, 12);
    if (!is_array($body)) fail('Invalid request.');
}
if (!$write && $path === '/api/health') {
    if (!one('SELECT id FROM workspace WHERE id=1')) throw new RuntimeException();
    respond(['status'=>'ok','service'=>'sldm-kanban','environment'=>$local?'development':'production']);
}
if (!$write && $path === '/auth/config') {
    respond(['passwordMode'=>true,'firstAdmin'=>!one('SELECT id FROM people LIMIT 1'),
        'devAuthEnabled'=>false,'googleConfigured'=>false,'environment'=>$local?'development':'production']);
}
require __DIR__.'/auth.php';
require __DIR__.'/directory.php';
require __DIR__.'/tasks.php';
if (!preg_match('~^/api/(people|projects|tasks)(?:/([a-zA-Z0-9_-]{1,64})(?:/(open-tasks|password-code))?)?$~D', $path, $matches)) missing();
$resource = $matches[1];
$id = $matches[2] ?? null;
$action = $matches[3] ?? null;
if ($action && $resource !== 'people') missing();
if ($resource === 'people') people($id, $action);
if ($resource === 'projects') projects($id);
tasks($id);
