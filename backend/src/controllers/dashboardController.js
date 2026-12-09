const taskService = require('../services/taskService');

async function getStats(req, res) {
  const dashboard = await taskService.getDashboardStats(req.user.id);

  res.status(200).json({
    success: true,
    data: dashboard,
  });
}

module.exports = {
  getStats,
};
