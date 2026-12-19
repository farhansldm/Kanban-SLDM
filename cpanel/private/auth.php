<?php
declare(strict_types=1);
function throttle(string $key, int $limit): void {
    $slot = intdiv(time(), 600);
    $bucket = digest($key.':'.$slot);
    $upsert = defined('SLDM_PREVIEW') ? 'ON CONFLICT(bucket) DO UPDATE SET hits=hits+1'
        : 'ON DUPLICATE KEY UPDATE hits=hits+1';
    sql('INSERT INTO attempts VALUES (?,1,?) '.$upsert, [$bucket,($slot+1)*600]);
    if (one('SELECT hits FROM attempts WHERE bucket=?', [$bucket])['hits'] > $limit) {
        fail('Too many attempts. Try again in ten minutes.', 429, 'RATE_LIMITED');
    }
    if (random_int(1, 20) === 1) {
        sql('DELETE FROM attempts WHERE expires<=?', [time()]);
        sql('DELETE FROM sessions WHERE expires<=?', [time()]);
    }
}
function badLogin(): never { fail('Check the email, password or setup code.', 401, 'INVALID_CREDENTIALS'); }
function passwordInput(mixed $value, bool $new = false): string {
    if (!is_string($value) || mb_strlen($value)>256 || !trim($value)) badLogin();
    if ($new && mb_strlen($value)<15) fail('Use at least 15 characters.');
    // Fixed-length printable input prevents bcrypt truncation on long passphrases.
    return base64_encode(hash('sha384', $value, true));
}
function setPassword(string $id, string $verifier): void {
    sql("UPDATE people SET verifier=?, codeHash=NULL, codeExpires=NULL, status='active',
        activatedAt=COALESCE(activatedAt,?), updatedAt=? WHERE id=?", [$verifier,stamp(),stamp(),$id]);
    sql('DELETE FROM sessions WHERE personId=?', [$id]);
}
function issueCode(string $id): string {
    $code = token();
    sql('UPDATE people SET codeHash=?,codeExpires=? WHERE id=?', [digest($code),time()+1800,$id]);
    return $code;
}
function sessionCookie(string $value, int $expires): void {
    global $local;
    setcookie('sldm_session', $value, ['expires'=>$expires,'path'=>'/','httponly'=>true,'secure'=>!$local,'samesite'=>'Lax']);
}
if ($method === 'POST' && $path === '/auth/password/sign-in') {
    throttle('ip:'.$_SERVER['REMOTE_ADDR'], 100);
    $mail = email($body['email'] ?? null);
    throttle('login:'.$mail, 15);
    $setup = isset($body['code']);
    $password = passwordInput($body['password'] ?? null, $setup);
    $previous = one('SELECT id,verifier FROM people WHERE email=?', [$mail]);
    if (!$setup) {
        $dummy = '$2y$12$'.str_repeat('.',53);
        if (!password_verify($password, $previous['verifier'] ?? $dummy) || !$previous) badLogin();
    } else {
        $code = field($body['code'], 256);
        $hash = password_hash($password, PASSWORD_BCRYPT, ['cost'=>12]);
    }
    lockWorkspace();
    $p = one('SELECT * FROM people WHERE email=?', [$mail]);
    if ($setup) {
        if (!one('SELECT id FROM people LIMIT 1')) {
            if ($preview) {
                if (!hash_equals($config['setupDigest'],digest($code))) badLogin();
            } elseif (strlen($config['setup']) < 32 || !hash_equals($config['setup'], $code)) badLogin();
            $id = token();
            sql("INSERT INTO people(id,email,displayName,role,status,createdAt,updatedAt)
                VALUES (?,?,?,'admin','pending',?,?)", [$id,$mail,substr(explode('@',$mail)[0],0,120),stamp(),stamp()]);
        } else {
            if (!$p || $p['status']==='inactive' || $p['codeExpires']<=time() ||
                !hash_equals($p['codeHash'] ?? '', digest($code))) badLogin();
            $id = $p['id'];
        }
        setPassword($id,$hash);
    } else {
        if (!$p || $p['status']!=='active' || $previous['verifier']!==$p['verifier']) badLogin();
        $id = $p['id'];
    }
    $cookie = token();
    $expires = time()+604800;
    sql('INSERT INTO sessions VALUES (?,?,?,?)', [digest($cookie),$id,token(),$expires]);
    sessionCookie($cookie,$expires);
    respond(['authenticated'=>true]);
}
if ($path === '/auth/dev-login') missing();
$sessionKey = digest((string)($_COOKIE['sldm_session'] ?? ''));
if ($path === '/auth/password/change') throttle('change:'.$_SERVER['REMOTE_ADDR'], 30);
if ($write) lockWorkspace();
else $db->beginTransaction();
$session = one("SELECT s.* FROM sessions s JOIN people p ON p.id=s.personId
    WHERE s.digest=? AND s.expires>? AND p.status='active'", [$sessionKey,time()]);
if (!$session) fail('Please sign in.',401,'UNAUTHENTICATED');
$actor = one('SELECT id,email,displayName,role,status,createdAt,updatedAt FROM people WHERE id=?', [$session['personId']]);
$uid = $actor['id'];
if ($write && !hash_equals($session['csrf'], $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) fail('Reload and try again.',403,'CSRF_INVALID');
if (!$write && $path === '/api/me') respond(['authenticated'=>true,'user'=>$actor+['passwordMode'=>true],
    'csrfToken'=>$session['csrf'],'sessionExpiresAt'=>gmdate('c',$session['expires'])]);
if ($method === 'POST' && in_array($path, ['/auth/logout','/auth/password/change'], true)) {
    if ($path === '/auth/password/change') {
        $old = one('SELECT verifier FROM people WHERE id=?', [$uid]);
        if (!password_verify(passwordInput($body['current'] ?? null), $old['verifier'])) badLogin();
        setPassword($uid, password_hash(passwordInput($body['password'] ?? null,true),PASSWORD_BCRYPT,['cost'=>12]));
    }
    sql('DELETE FROM sessions WHERE digest=?', [$sessionKey]);
    sessionCookie('',1);
    respond(['ok'=>true]);
}
