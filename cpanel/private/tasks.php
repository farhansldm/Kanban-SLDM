<?php
declare(strict_types=1);

const STAGES = ['pending','in_progress','done'];
const FROM_TASK = ' FROM tasks t JOIN projects p ON t.projectId=p.id ';
const CARD_SQL = 'SELECT t.*, p.title projectTitle,p.area projectArea,p.labels projectLabels,
    p.archivedAt projectArchivedAt,a.displayName asName,a.email asEmail,a.status asStatus,
    c.displayName createdByName'.FROM_TASK.'
    JOIN people c ON c.id=t.createdBy LEFT JOIN people a ON a.id=t.assigneeId ';

function card(array $t): array {
    $t['projectLabels'] = json_decode($t['projectLabels'],true);
    $t['isProjectArchived'] = (bool)$t['projectArchivedAt'];
    $t['isBlocked'] = (bool)$t['isBlocked'];
    $t['stageAgeDays'] = max(0,intdiv(time()-strtotime($t['lastStageChangeAt']),86400));
    $t['isOverdue'] = $t['status']!=='done' && $t['dueDate'] && $t['dueDate']<gmdate('Y-m-d');
    $t['isStale'] = $t['status']==='in_progress' && $t['stageAgeDays']>=5;
    $t['assignee'] = !$t['assigneeId'] ? null : ['id'=>$t['assigneeId'],'displayName'=>$t['asName'],
        'email'=>$t['asEmail'],'status'=>$t['asStatus'],'isInactive'=>$t['asStatus']==='inactive'];
    unset($t['asName'],$t['asEmail'],$t['asStatus'],$t['fingerprint']);
    return $t;
}
function detail(string $id): array {
    $task = card(one(CARD_SQL.'WHERE t.id=?',[$id]) ?? missing());
    $events = sql('SELECT e.*,a.displayName actorName,a.status actorStatus,
        o.displayName oldAssigneeName,o.status oldAssigneeStatus,n.displayName newAssigneeName,n.status newAssigneeStatus
        FROM task_events e JOIN people a ON a.id=e.actorId LEFT JOIN people o ON o.id=e.oldAssigneeId
        LEFT JOIN people n ON n.id=e.newAssigneeId WHERE taskId=? ORDER BY e.id DESC',[$id])->fetchAll();
    foreach ($events as &$e) {
        foreach (['actor','oldAssignee','newAssignee'] as $key) {
            $e[$key] = !$e[$key.'Id'] ? null : ['id'=>$e[$key.'Id'],'displayName'=>$e[$key.'Name'],
                'isInactive'=>$e[$key.'Status']==='inactive'];
            unset($e[$key.'Name'],$e[$key.'Status'],$e[$key.'Id']);
        }
    }
    return $task + ['events'=>$events];
}
function recordChanges(array $old, string $status, ?string $assignee, int $version): void {
    global $uid;
    $types = [];
    if ($version===1) $types[] = 'created';
    else {
        if ($old['status']!==$status) $types[] = 'status_changed';
        if ($old['assigneeId']!==$assignee) $types[] = 'assignee_changed';
    }
    foreach ($types as $type) {
        sql('INSERT INTO task_events(taskId,eventType,taskVersion,createdAt,actorId,oldStatus,newStatus,oldAssigneeId,newAssigneeId)
             VALUES (?,?,?,?,?,?,?,?,?)',[$old['id'],$type,$version,stamp(),$uid,$old['status'] ?? null,$status,
             $old['assigneeId'] ?? null,$assignee]);
    }
}
function board(): never {
    global $uid;
    $q = $_GET;
    foreach ($q as $v) if (!is_string($v) || strlen($v)>512) fail('Invalid filter.');
    $limit = filter_var($q['limit'] ?? 25,FILTER_VALIDATE_INT);
    if (!$limit || $limit<1 || $limit>100) fail('Invalid page size.');
    $where = ' WHERE 1=1';
    $params = [];
    $activeProject = null;
    if (!empty($q['projectId'])) {
        $activeProject = projectRows($q['projectId'])[0] ?? missing();
        $where .= ' AND p.id=?';
        $params[] = $activeProject['id'];
    } elseif (!in_array($q['includeArchived'] ?? '',['true','1'],true)) $where .= ' AND p.archivedAt IS NULL';
    if (($q['view'] ?? '')==='mine') {
        $where .= ' AND t.assigneeId=?';
        $params[] = $uid;
    } elseif (($q['assigneeId'] ?? '')==='unassigned') $where .= ' AND t.assigneeId IS NULL';
    elseif (!empty($q['assigneeId'])) {
        $where .= ' AND t.assigneeId=?';
        $params[] = $q['assigneeId'];
    }
    if (!empty($q['area'])) {
        $where .= ' AND p.area=?';
        $params[] = $q['area'];
    }
    if (isset($q['label']) && $q['label']!=='') {
        $where .= defined('SLDM_PREVIEW') ? ' AND has_label(p.labels,?)'
            : ' AND JSON_CONTAINS(LOWER(p.labels),JSON_QUOTE(LOWER(?)))';
        $params[] = $q['label'];
    }
    if (isset($q['q']) && trim($q['q'])!=='') {
        $where .= ' AND (LOCATE(?,t.title)>0 OR LOCATE(?,t.description)>0 OR LOCATE(?,p.title)>0)';
        array_push($params,...array_fill(0,3,trim($q['q'])));
    }
    $flags = [
        'unassigned'=>"t.assigneeId IS NULL AND t.status='pending'",
        'stale'=>"t.status='in_progress' AND t.lastStageChangeAt<='".gmdate('Y-m-d\TH:i:s',time()-432000).".999999Z'",
        'overdue'=>"t.dueDate<UTC_DATE() AND t.status!='done'",
        'blocked'=>"t.isBlocked=1 AND t.status!='done'",
    ];
    $sums = [];
    foreach ($flags as $key=>$condition) $sums[] = "COALESCE(SUM($condition),0) AS $key";
    $triageSummary = array_map('intval',one('SELECT '.implode(',',$sums).FROM_TASK.$where,$params));
    if (isset($q['triage'])) $where .= ' AND ('.($flags[$q['triage']] ?? fail('Invalid triage filter.')).')';
    if (isset($q['doneWindowDays']) && $q['doneWindowDays']!=='all') {
        $days = filter_var($q['doneWindowDays'],FILTER_VALIDATE_INT);
        if (!$days || $days<1 || $days>3650) fail('Invalid date range.');
        $where .= " AND (t.status!='done' OR t.completedAt>=?)";
        $params[] = gmdate('Y-m-d\TH:i:s',time()-$days*86400);
    }
    $counts = sql('SELECT t.status,COUNT(*)'.FROM_TASK.$where.' GROUP BY t.status',$params)->fetchAll(PDO::FETCH_KEY_PAIR);
    $columns = [];
    $totalMatchingCards = 0;
    $keys = ['pending'=>'cursorPending','in_progress'=>'cursorInProgress','done'=>'cursorDone'];
    foreach (isset($q['column'])?[choice($q['column'],STAGES)]:STAGES as $stage) {
        $args = [...$params,$stage];
        $cond = $where.' AND t.status=?';
        if (isset($q[$keys[$stage]])) {
            $cursor = json_decode((string)base64_decode($q[$keys[$stage]],true),true,3);
            if (!is_array($cursor) || !is_string($cursor[0] ?? null) || !is_string($cursor[1] ?? null)) fail('Invalid cursor.');
            $cond .= ' AND (t.lastStageChangeAt<? OR (t.lastStageChangeAt=? AND t.id>?))';
            array_push($args,$cursor[0],$cursor[0],$cursor[1]);
        }
        $items = sql(CARD_SQL.$cond.' ORDER BY t.lastStageChangeAt DESC,t.id LIMIT '.($limit+1),$args)->fetchAll();
        $hasMore = count($items)>$limit;
        if ($hasMore) array_pop($items);
        $last = end($items);
        $nextCursor = $hasMore ? base64_encode(json_encode([$last['lastStageChangeAt'],$last['id']])) : null;
        $items = array_map('card',$items);
        $totalCount = (int)($counts[$stage] ?? 0);
        $totalMatchingCards += $totalCount;
        $columns[$stage] = compact('items','totalCount','hasMore','nextCursor');
    }
    respond(compact('columns','totalMatchingCards','activeProject','triageSummary'));
}

function tasks(?string $id): never {
    global $method,$body,$uid;
    if ($method==='GET') {
        if (!$id) board();
        respond(['task'=>detail($id)]);
    }
    if ($method!==($id?'PATCH':'POST')) missing();
    $create = !$id;
    $id = $id ?? field($body['id'] ?? null,64);
    if (!preg_match('/^[A-Za-z0-9_-]{8,64}$/D',$id)) fail('Invalid task ID.');
    $old = one('SELECT * FROM tasks WHERE id=?',[$id]);
    if (!$create && !$old) missing();
    if (!$create && ($body['version'] ?? null)!==$old['version']) {
        fail('Another teammate updated this card. Review the latest version.',409,'VERSION_CONFLICT',['current'=>detail($id)]);
    }
    $v = $body + ($create?[]:$old);
    $project = $create ? field($body['projectId'] ?? null,64) : $old['projectId'];
    $title = field($v['title'] ?? null,200);
    $desc = field($v['description'] ?? '',8000,false);
    $status = choice($v['status'] ?? 'pending',STAGES);
    $assignee = strtolower(field($v['assigneeId'] ?? null,64,false)) ?: null;
    if (!$assignee && $status==='in_progress') fail('Assign someone before starting.',400,'ASSIGNEE_REQUIRED');
    $due = field($v['dueDate'] ?? null,10,false) ?: null;
    if ($due && (!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$due) || !checkdate((int)substr($due,5,2),(int)substr($due,8), (int)substr($due,0,4)) || $due<'1000-01-01')) fail('Invalid date.');
    $link = field($v['link'] ?? null,2048,false) ?: null;
    if ($link && (!filter_var($link,FILTER_VALIDATE_URL) || !preg_match('~^https?://~i',$link))) fail('Use an HTTP or HTTPS link.');
    $blocked = $status!=='done' && choice($body['isBlocked'] ?? (bool)($create?false:$old['isBlocked']),[true,false]);
    $reason = $blocked ? (field($v['blockedReason'] ?? null,280,false) ?: null) : null;
    $values = [$title,$desc,$status,$assignee,$due,$link,(int)$blocked,$reason];
    $fingerprint = digest(json_encode([$uid,$project,$values],JSON_THROW_ON_ERROR));
    if ($create && $old) {
        if ($old['fingerprint']!==$fingerprint) fail('Task ID already used.',409,'IDEMPOTENCY_MISMATCH');
        respond(['task'=>detail($id),'created'=>false]);
    }
    $p = one('SELECT archivedAt FROM projects WHERE id=?',[$project]) ?? missing();
    if ($p['archivedAt']) fail('Archived projects are read-only.',409,'PROJECT_ARCHIVED');
    if ($assignee && ($create || $assignee!==$old['assigneeId'] || $status!=='done')) activePerson($assignee);
    $now = stamp();
    $completed = $status==='done' ? ($create?$now:($old['completedAt'] ?? $now)) : null;
    if ($create) {
        sql('INSERT INTO tasks(title,description,status,assigneeId,dueDate,link,isBlocked,blockedReason,
            id,projectId,createdBy,createdAt,updatedAt,lastStageChangeAt,completedAt,version,fingerprint)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?)',[...$values,$id,$project,$uid,$now,$now,$now,$completed,$fingerprint]);
        recordChanges(['id'=>$id],$status,$assignee,1);
    } else {
        $fields = ['title','description','status','assigneeId','dueDate','link','isBlocked','blockedReason'];
        if (array_map(fn($k)=>$old[$k],$fields)!==$values) {
            sql('UPDATE tasks SET title=?,description=?,status=?,assigneeId=?,dueDate=?,link=?,isBlocked=?,blockedReason=?,
                updatedAt=?,lastStageChangeAt=?,completedAt=?,version=version+1 WHERE id=?',
                [...$values,$now,$old['status']===$status?$old['lastStageChangeAt']:$now,$completed,$id]);
            recordChanges($old,$status,$assignee,$old['version']+1);
        }
    }
    respond(['task'=>detail($id),'created'=>$create],$create?201:200);
}
