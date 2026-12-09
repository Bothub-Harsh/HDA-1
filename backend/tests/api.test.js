const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

// Configure deterministic test environment before loading app modules
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret_key_for_cloudtask_verification_min_32_chars';
process.env.JWT_EXPIRES_IN = '1h';
process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/cloudtask_test';

const db = require('../src/config/db');
const { createApp } = require('../src/app');

// Simple in-memory PostgreSQL query stub to verify API routes, auth, validation,
// bcrypt hashing, JWT middleware, and task ownership isolation end-to-end.
function installMockDatabase() {
  const users = [];
  const tasks = [];
  let userSeq = 1;
  let taskSeq = 1;
  let dbHealthy = true;

  db.checkDatabaseConnection = async () => {
    if (!dbHealthy) {
      throw new Error('Connection refused');
    }
    return true;
  };

  db.query = async (sql, params = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();

    if (normalized.startsWith('SELECT id FROM users WHERE LOWER(email) = LOWER($1)')) {
      const email = String(params[0]).toLowerCase();
      const match = users.find((u) => u.email.toLowerCase() === email);
      return { rows: match ? [{ id: match.id }] : [] };
    }

    if (normalized.startsWith('INSERT INTO users')) {
      const [name, email, passwordHash] = params;
      if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
        const err = new Error('duplicate key');
        err.code = '23505';
        throw err;
      }
      const user = {
        id: userSeq++,
        name,
        email,
        password_hash: passwordHash,
        created_at: new Date().toISOString(),
      };
      users.push(user);
      return {
        rows: [
          {
            id: user.id,
            name: user.name,
            email: user.email,
            created_at: user.created_at,
          },
        ],
      };
    }

    if (normalized.startsWith('SELECT id, name, email, password_hash, created_at FROM users')) {
      const email = String(params[0]).toLowerCase();
      const match = users.find((u) => u.email.toLowerCase() === email);
      return { rows: match ? [match] : [] };
    }

    if (normalized.startsWith('SELECT id, name, email, created_at FROM users WHERE id = $1')) {
      const match = users.find((u) => u.id === params[0]);
      return {
        rows: match
          ? [
              {
                id: match.id,
                name: match.name,
                email: match.email,
                created_at: match.created_at,
              },
            ]
          : [],
      };
    }

    if (normalized.startsWith('INSERT INTO tasks')) {
      const [userId, title, description, status, priority, dueDate] = params;
      const now = new Date().toISOString();
      const task = {
        id: taskSeq++,
        user_id: userId,
        title,
        description,
        status,
        priority,
        due_date: dueDate,
        created_at: now,
        updated_at: now,
      };
      tasks.push(task);
      return { rows: [task] };
    }

    if (normalized.includes('AS "totalTasks"')) {
      const userTasks = tasks.filter((t) => t.user_id === params[0]);
      const today = new Date().toISOString().slice(0, 10);
      return {
        rows: [
          {
            totalTasks: userTasks.length,
            pendingTasks: userTasks.filter((t) => t.status === 'Pending').length,
            inProgressTasks: userTasks.filter((t) => t.status === 'In Progress').length,
            completedTasks: userTasks.filter((t) => t.status === 'Completed').length,
            overdueTasks: userTasks.filter(
              (t) => t.status !== 'Completed' && t.due_date && t.due_date < today
            ).length,
          },
        ],
      };
    }

    if (normalized.includes('LIMIT 5')) {
      const userTasks = tasks
        .filter((t) => t.user_id === params[0])
        .slice(-5)
        .reverse();
      return { rows: userTasks };
    }

    if (normalized.includes('FROM tasks WHERE id = $1 AND user_id = $2')) {
      const match = tasks.find((t) => t.id === params[0] && t.user_id === params[1]);
      return { rows: match ? [match] : [] };
    }

    if (normalized.includes('FROM tasks WHERE user_id = $1')) {
      let result = tasks.filter((t) => t.user_id === params[0]);
      let idx = 1;
      if (normalized.includes('status = $')) {
        const status = params[idx++];
        result = result.filter((t) => t.status === status);
      }
      if (normalized.includes('priority = $')) {
        const priority = params[idx++];
        result = result.filter((t) => t.priority === priority);
      }
      if (normalized.includes('ILIKE')) {
        const raw = String(params[idx++]).slice(1, -1).replace(/!([!%_])/g, '$1').toLowerCase();
        result = result.filter(
          (t) =>
            t.title.toLowerCase().includes(raw) ||
            t.description.toLowerCase().includes(raw)
        );
      }
      return { rows: result };
    }

    if (normalized.startsWith('UPDATE tasks SET title = $1')) {
      const [title, description, status, priority, dueDate, taskId, userId] = params;
      const task = tasks.find((t) => t.id === taskId && t.user_id === userId);
      if (!task) return { rows: [] };
      Object.assign(task, {
        title,
        description,
        status,
        priority,
        due_date: dueDate,
        updated_at: new Date().toISOString(),
      });
      return { rows: [task] };
    }

    if (normalized.startsWith('UPDATE tasks SET status = $1')) {
      const [status, taskId, userId] = params;
      const task = tasks.find((t) => t.id === taskId && t.user_id === userId);
      if (!task) return { rows: [] };
      task.status = status;
      task.updated_at = new Date().toISOString();
      return { rows: [task] };
    }

    if (normalized.startsWith('DELETE FROM tasks')) {
      const [taskId, userId] = params;
      const index = tasks.findIndex((t) => t.id === taskId && t.user_id === userId);
      if (index === -1) return { rows: [] };
      const [removed] = tasks.splice(index, 1);
      return { rows: [{ id: removed.id }] };
    }

    throw new Error(`Unhandled query in test stub: ${normalized}`);
  };

  return {
    setDbHealthy: (value) => {
      dbHealthy = value;
    },
  };
}

test('CloudTask REST API end-to-end behavior', async (t) => {
  const mockControl = installMockDatabase();
  const app = createApp();

  await t.test('GET /api/health returns 200 when database is connected and 503 when disconnected', async () => {
    const okRes = await request(app).get('/api/health');
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.status, 'ok');
    assert.equal(okRes.body.database, 'connected');

    mockControl.setDbHealthy(false);
    const errRes = await request(app).get('/api/health');
    assert.equal(errRes.status, 503);
    assert.equal(errRes.body.status, 'error');
    assert.equal(errRes.body.database, 'disconnected');
    mockControl.setDbHealthy(true);
  });

  let aliceToken = '';
  let bobToken = '';
  let aliceTaskId = null;

  await t.test('POST /api/auth/register validates input and registers users with hashed passwords', async () => {
    const badRes = await request(app).post('/api/auth/register').send({
      name: 'A',
      email: 'invalid-email',
      password: '123',
    });
    assert.equal(badRes.status, 400);
    assert.equal(badRes.body.success, false);

    const aliceRes = await request(app).post('/api/auth/register').send({
      name: 'Alice Cloud',
      email: 'Alice@Example.com',
      password: 'StrongPassword123!',
    });
    assert.equal(aliceRes.status, 201);
    assert.equal(aliceRes.body.data.user.email, 'alice@example.com');
    assert.equal(aliceRes.body.data.user.password_hash, undefined);
    assert.ok(aliceRes.body.data.token);
    aliceToken = aliceRes.body.data.token;

    const dupRes = await request(app).post('/api/auth/register').send({
      name: 'Alice Duplicate',
      email: 'alice@example.com',
      password: 'StrongPassword123!',
    });
    assert.equal(dupRes.status, 409);

    const bobRes = await request(app).post('/api/auth/register').send({
      name: 'Bob Cloud',
      email: 'bob@example.com',
      password: 'AnotherPassword123!',
    });
    assert.equal(bobRes.status, 201);
    bobToken = bobRes.body.data.token;
  });

  await t.test('POST /api/auth/login and GET /api/auth/me authenticate with JWT', async () => {
    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'WrongPassword',
    });
    assert.equal(badLogin.status, 401);

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'StrongPassword123!',
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.data.token);

    const unauthMe = await request(app).get('/api/auth/me');
    assert.equal(unauthMe.status, 401);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${aliceToken}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.data.user.email, 'alice@example.com');
  });

  await t.test('Task CRUD, filtering, dashboard stats, and cross-user isolation', async () => {
    const createRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        title: 'Configure Nginx reverse proxy',
        description: 'Forward /api requests to 127.0.0.1:3000',
        status: 'In Progress',
        priority: 'High',
        due_date: '2026-12-31',
      });
    assert.equal(createRes.status, 201);
    aliceTaskId = createRes.body.data.task.id;

    const listRes = await request(app)
      .get('/api/tasks?status=In%20Progress&priority=High&search=Nginx')
      .set('Authorization', `Bearer ${aliceToken}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.tasks.length, 1);

    // Bob cannot view, update, or delete Alice's task
    const bobGet = await request(app)
      .get(`/api/tasks/${aliceTaskId}`)
      .set('Authorization', `Bearer ${bobToken}`);
    assert.equal(bobGet.status, 404);

    const bobDelete = await request(app)
      .delete(`/api/tasks/${aliceTaskId}`)
      .set('Authorization', `Bearer ${bobToken}`);
    assert.equal(bobDelete.status, 404);

    // Invalid ID returns 400
    const badId = await request(app)
      .get('/api/tasks/not-a-number')
      .set('Authorization', `Bearer ${aliceToken}`);
    assert.equal(badId.status, 400);

    // Alice updates task status and details
    const patchRes = await request(app)
      .patch(`/api/tasks/${aliceTaskId}/status`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ status: 'Completed' });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.data.task.status, 'Completed');

    const putRes = await request(app)
      .put(`/api/tasks/${aliceTaskId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ title: 'Configure Nginx and ALB Health Check', priority: 'Medium' });
    assert.equal(putRes.status, 200);
    assert.equal(putRes.body.data.task.priority, 'Medium');

    // Dashboard stats match Alice's tasks only
    const statsRes = await request(app)
      .get('/api/dashboard/stats')
      .set('Authorization', `Bearer ${aliceToken}`);
    assert.equal(statsRes.status, 200);
    assert.equal(statsRes.body.data.stats.totalTasks, 1);
    assert.equal(statsRes.body.data.stats.completedTasks, 1);

    const delRes = await request(app)
      .delete(`/api/tasks/${aliceTaskId}`)
      .set('Authorization', `Bearer ${aliceToken}`);
    assert.equal(delRes.status, 200);
  });
});
