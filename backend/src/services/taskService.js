const db = require('../config/db');
const { AppError } = require('../middleware/errorHandler');

const TASK_COLUMNS =
  'id, user_id, title, description, status, priority, due_date, created_at, updated_at';

function buildSortClause(sortBy, order) {
  const dir = order === 'asc' ? 'ASC' : 'DESC';

  const sortExpressions = {
    created_at: `created_at ${dir}`,
    updated_at: `updated_at ${dir}`,
    due_date: `due_date ${dir} NULLS LAST, created_at DESC`,
    priority: `CASE priority WHEN 'High' THEN 3 WHEN 'Medium' THEN 2 ELSE 1 END ${dir}, created_at DESC`,
    title: `LOWER(title) ${dir}, created_at DESC`,
  };

  return sortExpressions[sortBy] || sortExpressions.created_at;
}

async function listTasks(userId, filters = {}) {
  const conditions = ['user_id = $1'];
  const params = [userId];

  if (filters.status) {
    params.push(filters.status);
    conditions.push(`status = $${params.length}`);
  }

  if (filters.priority) {
    params.push(filters.priority);
    conditions.push(`priority = $${params.length}`);
  }

  if (filters.search) {
    // Use '!' as explicit LIKE escape character so '%' and '_' in user input match literally
    const escapedSearch = filters.search.replace(/[!%_]/g, '!$&');
    params.push(`%${escapedSearch}%`);
    conditions.push(
      `(title ILIKE $${params.length} ESCAPE '!' OR description ILIKE $${params.length} ESCAPE '!')`
    );
  }

  const orderBy = buildSortClause(filters.sortBy, filters.order);
  const sql = `
    SELECT ${TASK_COLUMNS}
    FROM tasks
    WHERE ${conditions.join(' AND ')}
    ORDER BY ${orderBy}
  `;

  const { rows } = await db.query(sql, params);
  return rows;
}

async function createTask(userId, data) {
  const { rows } = await db.query(
    `INSERT INTO tasks (user_id, title, description, status, priority, due_date)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${TASK_COLUMNS}`,
    [
      userId,
      data.title,
      data.description,
      data.status,
      data.priority,
      data.due_date,
    ]
  );

  return rows[0];
}

async function getTaskById(userId, taskId) {
  // Scoping by both id and user_id prevents IDOR access and avoids leaking other users' task IDs
  const { rows } = await db.query(
    `SELECT ${TASK_COLUMNS}
     FROM tasks
     WHERE id = $1 AND user_id = $2`,
    [taskId, userId]
  );

  if (rows.length === 0) {
    throw new AppError('Task not found', 404);
  }

  return rows[0];
}

async function updateTask(userId, taskId, updates) {
  const existing = await getTaskById(userId, taskId);

  const merged = {
    title: updates.title !== undefined ? updates.title : existing.title,
    description:
      updates.description !== undefined
        ? updates.description
        : existing.description,
    status: updates.status !== undefined ? updates.status : existing.status,
    priority:
      updates.priority !== undefined ? updates.priority : existing.priority,
    due_date:
      updates.due_date !== undefined ? updates.due_date : existing.due_date,
  };

  const { rows } = await db.query(
    `UPDATE tasks
     SET title = $1,
         description = $2,
         status = $3,
         priority = $4,
         due_date = $5,
         updated_at = NOW()
     WHERE id = $6 AND user_id = $7
     RETURNING ${TASK_COLUMNS}`,
    [
      merged.title,
      merged.description,
      merged.status,
      merged.priority,
      merged.due_date,
      taskId,
      userId,
    ]
  );

  return rows[0];
}

async function updateTaskStatus(userId, taskId, status) {
  const { rows } = await db.query(
    `UPDATE tasks
     SET status = $1,
         updated_at = NOW()
     WHERE id = $2 AND user_id = $3
     RETURNING ${TASK_COLUMNS}`,
    [status, taskId, userId]
  );

  if (rows.length === 0) {
    throw new AppError('Task not found', 404);
  }

  return rows[0];
}

async function deleteTask(userId, taskId) {
  const { rows } = await db.query(
    `DELETE FROM tasks
     WHERE id = $1 AND user_id = $2
     RETURNING id`,
    [taskId, userId]
  );

  if (rows.length === 0) {
    throw new AppError('Task not found', 404);
  }

  return rows[0];
}

async function getDashboardStats(userId) {
  const statsQuery = db.query(
    `SELECT
       COUNT(*)::int AS "totalTasks",
       COUNT(*) FILTER (WHERE status = 'Pending')::int AS "pendingTasks",
       COUNT(*) FILTER (WHERE status = 'In Progress')::int AS "inProgressTasks",
       COUNT(*) FILTER (WHERE status = 'Completed')::int AS "completedTasks",
       COUNT(*) FILTER (WHERE status <> 'Completed' AND due_date < CURRENT_DATE)::int AS "overdueTasks"
     FROM tasks
     WHERE user_id = $1`,
    [userId]
  );

  const recentQuery = db.query(
    `SELECT ${TASK_COLUMNS}
     FROM tasks
     WHERE user_id = $1
     ORDER BY updated_at DESC, created_at DESC
     LIMIT 5`,
    [userId]
  );

  const [statsResult, recentResult] = await Promise.all([
    statsQuery,
    recentQuery,
  ]);

  return {
    stats: statsResult.rows[0],
    recentTasks: recentResult.rows,
  };
}

module.exports = {
  listTasks,
  createTask,
  getTaskById,
  updateTask,
  updateTaskStatus,
  deleteTask,
  getDashboardStats,
};
