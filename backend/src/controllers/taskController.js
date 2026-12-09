const taskService = require('../services/taskService');
const {
  parsePositiveIntId,
  validateTaskFields,
  validateTaskStatusInput,
  validateTaskFilters,
} = require('../middleware/validate');

async function getTasks(req, res) {
  const filters = validateTaskFilters(req.query);
  const tasks = await taskService.listTasks(req.user.id, filters);

  res.status(200).json({
    success: true,
    data: {
      tasks,
      count: tasks.length,
    },
  });
}

async function createTask(req, res) {
  const input = validateTaskFields(req.body, { isCreate: true });
  const task = await taskService.createTask(req.user.id, input);

  res.status(201).json({
    success: true,
    message: 'Task created successfully',
    data: { task },
  });
}

async function getTaskById(req, res) {
  const taskId = parsePositiveIntId(req.params.id, 'task ID');
  const task = await taskService.getTaskById(req.user.id, taskId);

  res.status(200).json({
    success: true,
    data: { task },
  });
}

async function updateTask(req, res) {
  const taskId = parsePositiveIntId(req.params.id, 'task ID');
  const input = validateTaskFields(req.body, { isCreate: false });
  const task = await taskService.updateTask(req.user.id, taskId, input);

  res.status(200).json({
    success: true,
    message: 'Task updated successfully',
    data: { task },
  });
}

async function updateTaskStatus(req, res) {
  const taskId = parsePositiveIntId(req.params.id, 'task ID');
  const status = validateTaskStatusInput(req.body);
  const task = await taskService.updateTaskStatus(req.user.id, taskId, status);

  res.status(200).json({
    success: true,
    message: 'Task status updated successfully',
    data: { task },
  });
}

async function deleteTask(req, res) {
  const taskId = parsePositiveIntId(req.params.id, 'task ID');
  await taskService.deleteTask(req.user.id, taskId);

  res.status(200).json({
    success: true,
    message: 'Task deleted successfully',
  });
}

module.exports = {
  getTasks,
  createTask,
  getTaskById,
  updateTask,
  updateTaskStatus,
  deleteTask,
};
