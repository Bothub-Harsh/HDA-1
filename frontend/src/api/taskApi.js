import apiClient from './client';

export async function fetchDashboardStats() {
  const response = await apiClient.get('/dashboard/stats');
  return response.data.data;
}

export async function fetchTasks(params = {}) {
  const query = {};
  if (params.search) query.search = params.search;
  if (params.status && params.status !== 'All') query.status = params.status;
  if (params.priority && params.priority !== 'All') query.priority = params.priority;
  if (params.sortBy) query.sortBy = params.sortBy;
  if (params.order) query.order = params.order;

  const response = await apiClient.get('/tasks', { params: query });
  return response.data.data;
}

export async function createTask(payload) {
  const response = await apiClient.post('/tasks', payload);
  return response.data.data.task;
}

export async function updateTask(taskId, payload) {
  const response = await apiClient.put(`/tasks/${taskId}`, payload);
  return response.data.data.task;
}

export async function updateTaskStatus(taskId, status) {
  const response = await apiClient.patch(`/tasks/${taskId}/status`, { status });
  return response.data.data.task;
}

export async function deleteTask(taskId) {
  const response = await apiClient.delete(`/tasks/${taskId}`);
  return response.data;
}
