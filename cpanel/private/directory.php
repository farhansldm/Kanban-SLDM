<?php
declare(strict_types=1);

function counts(array $row): array {
    return ['pending'=>(int)$row['pending'], 'inProgress'=>(int)$row['inProgress'],
        'done'=>(int)$row['done'], 'total'=>(int)$row['pending']+(int)$row['inProgress']+(int)$row['done']];
}
function directoryRows(?string $id=null): array {
    $rows = sql("SELECT p.id,p.email,p.displayName,p.role,p.status,p.invitedBy,p.activatedAt,p.deactivatedAt,
        p.createdAt,p.updatedAt,p.verifier IS NOT NULL AS isBoundToProvider,c.pending,c.inProgress,c.done
        FROM people p LEFT JOIN (
          SELECT t.assigneeId, SUM(t.status='pending' AND j.archivedAt IS NULL) pending,
            SUM(t.status='in_progress' AND j.archivedAt IS NULL) inProgress, SUM(t.status='done') done
          FROM tasks t JOIN projects j ON t.projectId=j.id GROUP BY t.assigneeId
        ) c ON c.assigneeId=p.id ".($id?'WHERE p.id=? ':'').'ORDER BY p.displayName,p.id', $id?[$id]:[])->fetchAll();
    foreach ($rows as &$row) {
        $row['taskCounts'] = counts($row);
        $row['isBoundToProvider'] = (bool)$row['isBoundToProvider'];
        unset($row['pending'],$row['inProgress'],$row['done']);
    }
    return $rows;
}
function activePerson(string $id): void {
    if (!one("SELECT id FROM people WHERE id=? AND status='active'", [$id])) {
        fail('Select an active teammate.',409,'ASSIGNEE_INACTIVE');
    }
}
function people(?string $id, ?string $action): never {
    global $method,$body,$uid,$origin;
    if (!$id && $method==='GET') {
        $people = directoryRows();
        $assignablePeople = array_values(array_filter($people,fn($p)=>$p['status']==='active'));
        respond(compact('people','assignablePeople'));
    }
    admin();
    if (!$id && $method==='POST') {
        $mail = email($body['email'] ?? null);
        $name = field($body['displayName'] ?? null,120,false);
        if ($name==='') $name = field(str_replace(['.','_','-'],' ',explode('@',$mail)[0]),120);
        $role = choice($body['role'] ?? 'member',['admin','member']);
        if (one('SELECT id FROM people WHERE email=?',[$mail])) fail('Email already registered.',409,'DUPLICATE_EMAIL');
        $id = token();
        sql("INSERT INTO people(id,email,displayName,role,status,invitedBy,createdAt,updatedAt)
             VALUES (?,?,?,?,'pending',?,?,?)",[$id,$mail,$name,$role,$uid,stamp(),stamp()]);
        respond(['person'=>directoryRows($id)[0],'setupCode'=>issueCode($id),'inviteShareUrl'=>$origin.'/login'],201);
    }
    if (!$id) missing();
    $id = strtolower($id);
    $person = directoryRows($id)[0] ?? missing();
    if ($action==='password-code' && $method==='POST') {
        if ($id===$uid || $person['status']==='inactive') fail('Choose another active or pending teammate.');
        respond(['setupCode'=>issueCode($id)]);
    }
    $openTasks = sql("SELECT t.id,t.title,t.version,t.projectId,t.status,t.dueDate,p.title projectTitle,p.area projectArea
        FROM tasks t JOIN projects p ON p.id=t.projectId WHERE t.assigneeId=? AND t.status!='done'
        AND p.archivedAt IS NULL ORDER BY t.status,t.title",[$id])->fetchAll();
    if ($action==='open-tasks' && $method==='GET') {
        $counts = $person['taskCounts'] + ['openTotal'=>count($openTasks)];
        respond(compact('person','openTasks','counts'));
    }
    if ($action || $method!=='PATCH') missing();
    checkRevision($person);
    $role = choice($body['role'] ?? $person['role'],['admin','member']);
    $name = field($body['displayName'] ?? $person['displayName'],120);
    $status = isset($body['status']) ? choice($body['status'],['active','inactive']) : $person['status'];
    if ($status==='active' && !$person['isBoundToProvider']) {
        if ($person['status']==='pending') fail('Use an activation code to sign in.');
        $status = 'pending';
    }
    if ($person['role']==='admin' && $person['status']==='active' && ($role!=='admin' || $status!=='active')
        && !one("SELECT id FROM people WHERE status='active' AND role='admin' AND id<>?",[$id])) {
        fail('Keep at least one active administrator.',409,'LAST_ADMIN_PROTECTED');
    }
    if ($status==='inactive' && $person['status']!=='inactive') {
        if ($openTasks && !isset($body['openTaskAction'])) fail('Resolve open work first.',409,'OPEN_TASKS_REQUIRE_TRIAGE');
        $next = null;
        if ($openTasks && choice($body['openTaskAction'],['reassign','return_to_pending'])==='reassign') {
            $next = field($body['reassignToId'] ?? null,64);
            $next = strtolower($next);
            if ($next===$id) fail('Choose a different teammate.');
            activePerson($next);
        }
        foreach ($openTasks as $task) {
            $statusNext = $next ? $task['status'] : 'pending';
            $now = stamp();
            sql('UPDATE tasks SET assigneeId=?, lastStageChangeAt=CASE WHEN status=? THEN lastStageChangeAt ELSE ? END,
                status=?,version=version+1,updatedAt=? WHERE id=?',[$next,$statusNext,$now,$statusNext,$now,$task['id']]);
            recordChanges($task+['assigneeId'=>$id],$statusNext,$next,$task['version']+1);
        }
        sql('DELETE FROM sessions WHERE personId=?',[$id]);
        sql('UPDATE people SET codeHash=NULL,codeExpires=NULL WHERE id=?',[$id]);
    }
    sql('UPDATE people SET role=?, displayName=?,status=?,deactivatedAt=?,updatedAt=? WHERE id=?',
        [$role,$name,$status,$status==='inactive'?stamp():null,stamp(),$id]);
    respond(['person'=>directoryRows($id)[0]]);
}

function projectRows(?string $id=null, bool $include=true): array {
    $rows = sql("SELECT p.*,u.displayName createdByName,c.pending,c.inProgress,c.done
        FROM projects p JOIN people u ON u.id=p.createdBy LEFT JOIN
        (SELECT projectId,SUM(status='pending') pending,SUM(status='in_progress') inProgress,
        SUM(status='done') done FROM tasks GROUP BY projectId) c ON c.projectId=p.id ".
        ($id?'WHERE p.id=? ':($include?'':'WHERE p.archivedAt IS NULL ')).
        'ORDER BY p.title,p.id',$id?[$id]:[])->fetchAll();
    foreach ($rows as &$p) {
        $p['labels'] = json_decode($p['labels'],true);
        $p['isArchived'] = $p['isReadOnly'] = (bool)$p['archivedAt'];
        $p['taskCounts'] = counts($p);
        unset($p['pending'],$p['inProgress'],$p['done']);
    }
    return $rows;
}
function projects(?string $id): never {
    global $method,$uid,$body;
    if ($method==='GET') {
        if ($id) respond(['project'=>projectRows($id)[0] ?? missing()]);
        $projects = projectRows(null,($_GET['includeArchived'] ?? 'true')!=='false');
        $availableLabels = array_values(array_unique(array_merge([], ...array_column($projects,'labels'))));
        natcasesort($availableLabels);
        respond(['projects'=>$projects,'availableLabels'=>array_values($availableLabels)]);
    }
    admin();
    if ($method!==($id?'PATCH':'POST')) missing();
    $old = $id ? (projectRows($id)[0] ?? missing()) : [];
    if ($id) checkRevision($old);
    if (!empty($old['archivedAt']) && (($body['archived'] ?? true)!==false ||
        array_intersect(['title','area','description','labels'],array_keys($body)))) {
        fail('Restore the project before editing.',409,'PROJECT_ARCHIVED');
    }
    $p = $body + $old;
    $title = field($p['title'] ?? null,140);
    $area = choice($p['area'] ?? null,['Websites','Marketing','Internal']);
    $desc = field($p['description'] ?? '',1000,false);
    $labels = $p['labels'] ?? [];
    if (!is_array($labels) || !array_is_list($labels) || count($labels)>12) fail('Choose up to 12 labels.');
    $clean = [];
    foreach ($labels as $label) {
        $name = field($label,50);
        $clean[mb_strtolower($name)] = $name;
    }
    $labels = json_encode(array_values($clean),JSON_THROW_ON_ERROR);
    if (one('SELECT id FROM projects WHERE title=? AND id<>?',[$title,$id ?? ''])) fail('Project name already exists.',409,'DUPLICATE_PROJECT');
    if (!$id) {
        $id = token();
        sql('INSERT INTO projects(id,title,area,description,labels,createdBy,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?)',
            [$id,$title,$area,$desc,$labels,$uid,stamp(),stamp()]);
    } else {
        $archived = choice($body['archived'] ?? false,[true,false]) ? stamp() : null;
        sql('UPDATE projects SET title=?,area=?,description=?,labels=?,archivedAt=?,updatedAt=? WHERE id=?',
            [$title,$area,$desc,$labels,$archived,stamp(),$id]);
        if ($old['archivedAt'] && !$archived) {
            $stranded = sql("SELECT t.* FROM tasks t JOIN people p ON t.assigneeId=p.id
                WHERE t.projectId=? AND t.status!='done' AND p.status!='active'",[$id])->fetchAll();
            foreach ($stranded as $t) {
                sql("UPDATE tasks SET assigneeId=NULL,status='pending',version=version+1,
                    updatedAt=?,lastStageChangeAt=? WHERE id=?",[stamp(),stamp(),$t['id']]);
                recordChanges($t,'pending',null,$t['version']+1);
            }
        }
    }
    respond(['project'=>projectRows($id)[0]],$method==='POST'?201:200);
}
