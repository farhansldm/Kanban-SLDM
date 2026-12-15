import { computeTaskCreateFingerprint } from '../../src/shared/validators.js';


function isoHoursAgo(hours) {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function calendarDaysFromNow(offsetDays) {
  const d = new Date(Date.now() + offsetDays * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

/**
 * Seeds pilot records idempotently into a migrated NodeD1Database.
 * @param {NodeD1Database} db
 */
export async function seedPilotWorkspace(db) {
  const existingCountRow = await db.prepare('SELECT COUNT(*) AS count FROM people').first();
  if (existingCountRow && Number(existingCountRow.count) > 0) {
    return { seeded: false, reason: 'Database already contains people records.' };
  }

  const tBase = isoHoursAgo(240);

  const people = [
    {
      id: 'per_alex_admin',
      email: 'alex@example.test',
      displayName: 'Alex Rivera',
      role: 'admin',
      status: 'active',
      issuer: 'https://accounts.google.com',
      subject: 'google-sub-alex-1001',
      invitedBy: null,
      activatedAt: tBase,
      deactivatedAt: null,
    },
    {
      id: 'per_maya_web',
      email: 'maya@example.test',
      displayName: 'Maya Chen',
      role: 'member',
      status: 'active',
      issuer: 'https://accounts.google.com',
      subject: 'google-sub-maya-1002',
      invitedBy: 'per_alex_admin',
      activatedAt: tBase,
      deactivatedAt: null,
    },
    {
      id: 'per_jordan_mkt',
      email: 'jordan@example.test',
      displayName: 'Jordan Patel',
      role: 'member',
      status: 'active',
      issuer: 'https://accounts.google.com',
      subject: 'google-sub-jordan-1003',
      invitedBy: 'per_alex_admin',
      activatedAt: tBase,
      deactivatedAt: null,
    },
    {
      id: 'per_priya_seo',
      email: 'priya@example.test',
      displayName: 'Priya Nair',
      role: 'member',
      status: 'active',
      issuer: 'https://accounts.google.com',
      subject: 'google-sub-priya-1004',
      invitedBy: 'per_alex_admin',
      activatedAt: tBase,
      deactivatedAt: null,
    },
    {
      id: 'per_sam_pending',
      email: 'sam@example.test',
      displayName: 'Sam Brooks',
      role: 'member',
      status: 'pending',
      issuer: null,
      subject: null,
      invitedBy: 'per_alex_admin',
      activatedAt: null,
      deactivatedAt: null,
    },
    {
      id: 'per_casey_inactive',
      email: 'casey@example.test',
      displayName: 'Casey Morgan',
      role: 'member',
      status: 'inactive',
      issuer: 'https://accounts.google.com',
      subject: 'google-sub-casey-1006',
      invitedBy: 'per_alex_admin',
      activatedAt: isoHoursAgo(400),
      deactivatedAt: isoHoursAgo(48),
    },
  ];

  const projects = [
    {
      id: 'prj_shopify_refresh',
      title: 'Client Storefront Refresh',
      area: 'Websites',
      description: 'Theme rebuild, PDP conversion layout updates, and checkout speed optimization.',
      labels: ['Shopify', 'React'],
      createdBy: 'per_alex_admin',
      createdAt: isoHoursAgo(200),
      archivedAt: null,
    },
    {
      id: 'prj_q1_launch_campaign',
      title: 'Product Launch Campaign',
      area: 'Marketing',
      description: 'Paid social creative rollout, UTM tracking verification, and search ad groups.',
      labels: ['TikTok', 'Facebook', 'Instagram', 'Google Ads'],
      createdBy: 'per_alex_admin',
      createdAt: isoHoursAgo(190),
      archivedAt: null,
    },
    {
      id: 'prj_sldm_seo',
      title: 'SLDM SEO',
      area: 'Internal',
      description: 'In-house technical SEO audit, title tag refresh, and core service page schema.',
      labels: ['In-house', 'Technical SEO'],
      createdBy: 'per_alex_admin',
      createdAt: isoHoursAgo(180),
      archivedAt: null,
    },
    {
      id: 'prj_legacy_microsite',
      title: 'Autumn Promo Microsite',
      area: 'Websites',
      description: 'Completed seasonal WordPress landing page preserved as an archived reference.',
      labels: ['WordPress'],
      createdBy: 'per_alex_admin',
      createdAt: isoHoursAgo(500),
      archivedAt: isoHoursAgo(72),
    },
  ];

  // Note: Insert active Casey temporarily if seeding Casey's historical Done card, then flip Casey inactive
  const statements = [];

  for (const p of people) {
    const initialStatus = p.id === 'per_casey_inactive' ? 'active' : p.status;
    statements.push(
      db
        .prepare(
          `INSERT INTO people (
            id, email, display_name, role, status,
            provider_issuer, provider_subject, invited_by,
            activated_at, deactivated_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          p.id,
          p.email,
          p.displayName,
          p.role,
          initialStatus,
          p.issuer,
          p.subject,
          p.invitedBy,
          p.activatedAt,
          null,
          tBase,
          tBase
        )
    );
  }

  for (const prj of projects) {
    // Insert unarchived first so historical tasks in prj_legacy_microsite can be seeded cleanly
    statements.push(
      db
        .prepare(
          `INSERT INTO projects (
            id, title, area, description, created_by, created_at, updated_at, archived_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`
        )
        .bind(
          prj.id,
          prj.title,
          prj.area,
          prj.description,
          prj.createdBy,
          prj.createdAt,
          prj.createdAt
        )
    );

    for (const label of prj.labels) {
      statements.push(
        db
          .prepare(
            `INSERT INTO project_labels (project_id, label, created_at) VALUES (?, ?, ?)`
          )
          .bind(prj.id, label, prj.createdAt)
      );
    }
  }

  const tasks = [
    {
      id: 'tsk_shopify_pdp_layout',
      projectId: 'prj_shopify_refresh',
      title: 'Update product page layout and sticky mobile add-to-cart bar',
      description: 'Implement new above-the-fold media gallery and variant selector specs on staging theme.',
      assigneeId: 'per_maya_web',
      status: 'in_progress',
      dueDate: calendarDaysFromNow(3),
      link: 'https://figma.com/file/sldm-storefront-pdp',
      isBlocked: false,
      blockedReason: null,
      createdBy: 'per_alex_admin',
      createdAt: isoHoursAgo(72),
      lastStageChangeAt: isoHoursAgo(18),
      completedAt: null,
    },
    {
      id: 'tsk_shopify_checkout_pixels',
      projectId: 'prj_shopify_refresh',
      title: 'Audit Shopify customer events pixel firing on thank-you page',
      description: 'Unassigned intake task waiting for sprint triage.',
      assigneeId: null,
      status: 'pending',
      dueDate: calendarDaysFromNow(5),
      link: null,
      isBlocked: false,
      blockedReason: null,
      createdBy: 'per_maya_web',
      createdAt: isoHoursAgo(20),
      lastStageChangeAt: isoHoursAgo(20),
      completedAt: null,
    },
    {
      id: 'tsk_mkt_ig_creative',
      projectId: 'prj_q1_launch_campaign',
      title: 'Review Instagram and TikTok launch creative hooks',
      description: 'Verify 9:16 safe zones, captions, and landing page UTM parameters across 4 ad variants.',
      assigneeId: 'per_jordan_mkt',
      status: 'in_progress',
      dueDate: calendarDaysFromNow(-1), // Overdue example for triage filter
      link: 'https://drive.google.com/drive/folders/sldm-q1-creatives',
      isBlocked: true,
      blockedReason: 'Waiting on client legal sign-off for comparison claim in Hook B.',
      createdBy: 'per_alex_admin',
      createdAt: isoHoursAgo(160),
      lastStageChangeAt: isoHoursAgo(140), // > 5 days in stage -> Stale triage badge
      completedAt: null,
    },
    {
      id: 'tsk_mkt_google_negatives',
      projectId: 'prj_q1_launch_campaign',
      title: 'Build shared negative keyword list for Google Ads non-brand campaigns',
      description: 'Exclude job seekers, DIY queries, and competitor support terms prior to launch.',
      assigneeId: null,
      status: 'pending',
      dueDate: calendarDaysFromNow(4),
      link: null,
      isBlocked: false,
      blockedReason: null,
      createdBy: 'per_jordan_mkt',
      createdAt: isoHoursAgo(12),
      lastStageChangeAt: isoHoursAgo(12),
      completedAt: null,
    },
    {
      id: 'tsk_seo_service_titles',
      projectId: 'prj_sldm_seo',
      title: 'Update title tags and H1 hierarchy on SLDM core service pages',
      description: 'Align Technical SEO, Shopify Builds, and Paid Social service pages with Q1 keyword map.',
      assigneeId: 'per_priya_seo',
      status: 'in_progress',
      dueDate: calendarDaysFromNow(2),
      link: 'https://example.test/services',
      isBlocked: false,
      blockedReason: null,
      createdBy: 'per_alex_admin',
      createdAt: isoHoursAgo(48),
      lastStageChangeAt: isoHoursAgo(8),
      completedAt: null,
    },
    {
      id: 'tsk_seo_xml_sitemap',
      projectId: 'prj_sldm_seo',
      title: 'Remove 301-redirected URLs from SLDM XML sitemap and resubmit in GSC',
      description: 'Verified clean 200 status codes across all 42 indexed URLs.',
      assigneeId: 'per_priya_seo',
      status: 'done',
      dueDate: calendarDaysFromNow(-3),
      link: 'https://search.google.com/search-console',
      isBlocked: false,
      blockedReason: null,
      createdBy: 'per_priya_seo',
      createdAt: isoHoursAgo(96),
      lastStageChangeAt: isoHoursAgo(24),
      completedAt: isoHoursAgo(24),
    },
    {
      id: 'tsk_casey_historical_done',
      projectId: 'prj_shopify_refresh',
      title: 'Export baseline Core Web Vitals benchmark before theme refactor',
      description: 'Historical task completed by Casey prior to offboarding (verifies inactive owner marker).',
      assigneeId: 'per_casey_inactive',
      status: 'done',
      dueDate: calendarDaysFromNow(-10),
      link: null,
      isBlocked: false,
      blockedReason: null,
      createdBy: 'per_alex_admin',
      createdAt: isoHoursAgo(190),
      lastStageChangeAt: isoHoursAgo(120),
      completedAt: isoHoursAgo(120),
    },
    {
      id: 'tsk_archived_microsite_dns',
      projectId: 'prj_legacy_microsite',
      title: 'Configure canonical tag pointing autumn promo microsite to main domain',
      description: 'Preserved inside archived project (verifies read-only archived card access).',
      assigneeId: 'per_maya_web',
      status: 'done',
      dueDate: calendarDaysFromNow(-20),
      link: null,
      isBlocked: false,
      blockedReason: null,
      createdBy: 'per_alex_admin',
      createdAt: isoHoursAgo(300),
      lastStageChangeAt: isoHoursAgo(250),
      completedAt: isoHoursAgo(250),
    },
  ];

  let evtCounter = 1;
  for (const t of tasks) {
    const fingerprint = computeTaskCreateFingerprint(t);
    statements.push(
      db
        .prepare(
          `INSERT INTO tasks (
            id, project_id, title, description, assignee_id, status,
            due_date, link, is_blocked, blocked_reason, create_fingerprint,
            created_by, created_at, updated_at, last_stage_change_at, completed_at, version
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .bind(
          t.id,
          t.projectId,
          t.title,
          t.description,
          t.assigneeId,
          t.status,
          t.dueDate,
          t.link,
          t.isBlocked ? 1 : 0,
          t.blockedReason,
          fingerprint,
          t.createdBy,
          t.createdAt,
          t.lastStageChangeAt,
          t.lastStageChangeAt,
          t.completedAt
        )
    );

    const evtId = `evt_seed_${String(evtCounter).padStart(4, '0')}`;
    evtCounter += 1;
    statements.push(
      db
        .prepare(
          `INSERT INTO task_events (
            id, task_id, actor_id, event_type,
            old_status, new_status, old_assignee_id, new_assignee_id,
            task_version, created_at
          ) VALUES (?, ?, ?, 'created', NULL, ?, NULL, ?, 1, ?)`
        )
        .bind(evtId, t.id, t.createdBy, t.status, t.assigneeId, t.createdAt)
    );
  }

  // Finalize Casey's inactive state & archive Legacy Microsite project
  statements.push(
    db
      .prepare(
        `UPDATE people SET status = 'inactive', deactivated_at = ?, updated_at = ? WHERE id = 'per_casey_inactive'`
      )
      .bind(isoHoursAgo(48), isoHoursAgo(48))
  );

  statements.push(
    db
      .prepare(
        `UPDATE projects SET archived_at = ?, updated_at = ? WHERE id = 'prj_legacy_microsite'`
      )
      .bind(isoHoursAgo(72), isoHoursAgo(72))
  );

  await db.batch(statements);

  return {
    seeded: true,
    counts: {
      people: people.length,
      projects: projects.length,
      tasks: tasks.length,
    },
  };
}
