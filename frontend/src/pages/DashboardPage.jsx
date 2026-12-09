import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getApiErrorMessage } from '../api/client';
import {
  createTask,
  fetchDashboardStats,
  updateTask,
  updateTaskStatus,
} from '../api/taskApi';
import {
  CheckCircleIcon,
  ClockIcon,
  EditIcon,
  PlusIcon,
  ProgressIcon,
  SpinnerIcon,
  TasksIcon,
} from '../components/Icons';
import { Layout } from '../components/Layout';
import {
  formatDueDate,
  isTaskOverdue,
  PriorityBadge,
  StatusBadge,
} from '../components/StatusBadge';
import { TaskModal } from '../components/TaskModal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const EMPTY_STATS = {
  totalTasks: 0,
  pendingTasks: 0,
  inProgressTasks: 0,
  completedTasks: 0,
  overdueTasks: 0,
};

export function DashboardPage() {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();

  const [stats, setStats] = useState(EMPTY_STATS);
  const [recentTasks, setRecentTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [saving, setSaving] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState(null);

  const loadDashboard = useCallback(async () => {
    setLoadError('');
    try {
      const data = await fetchDashboardStats();
      setStats(data.stats || EMPTY_STATS);
      setRecentTasks(data.recentTasks || []);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to load dashboard summary.');
      setLoadError(msg);
      showError(msg);
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  function openCreateModal() {
    setEditingTask(null);
    setModalOpen(true);
  }

  function openEditModal(task) {
    setEditingTask(task);
    setModalOpen(true);
  }

  async function handleSaveTask(payload) {
    setSaving(true);
    try {
      if (editingTask) {
        await updateTask(editingTask.id, payload);
        showSuccess('Task updated successfully.');
      } else {
        await createTask(payload);
        showSuccess('Task created successfully.');
      }
      setModalOpen(false);
      await loadDashboard();
    } catch (err) {
      showError(getApiErrorMessage(err, 'Unable to save task.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(taskId, nextStatus) {
    setUpdatingStatusId(taskId);
    try {
      await updateTaskStatus(taskId, nextStatus);
      showSuccess(`Task marked as ${nextStatus}.`);
      await loadDashboard();
    } catch (err) {
      showError(getApiErrorMessage(err, 'Failed to update task status.'));
    } finally {
      setUpdatingStatusId(null);
    }
  }

  const completionPct =
    stats.totalTasks > 0
      ? Math.round((stats.completedTasks / stats.totalTasks) * 100)
      : 0;

  const summaryCards = [
    {
      label: 'Total Tasks',
      value: stats.totalTasks,
      accent: 'bg-indigo-50 text-indigo-600',
      icon: TasksIcon,
    },
    {
      label: 'Pending',
      value: stats.pendingTasks,
      accent: 'bg-amber-50 text-amber-600',
      icon: ClockIcon,
    },
    {
      label: 'In Progress',
      value: stats.inProgressTasks,
      accent: 'bg-sky-50 text-sky-600',
      icon: ProgressIcon,
    },
    {
      label: 'Completed',
      value: stats.completedTasks,
      accent: 'bg-emerald-50 text-emerald-600',
      icon: CheckCircleIcon,
    },
  ];

  return (
    <Layout
      title="Dashboard"
      subtitle={`Welcome back, ${user?.name || 'Engineer'}`}
      onNewTask={openCreateModal}
    >
      {loadError && (
        <div className="mb-6 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadDashboard}
            className="rounded-md bg-rose-100 px-3 py-1 font-medium text-rose-800 hover:bg-rose-200"
          >
            Retry
          </button>
        </div>
      )}

      {/* Summary metric cards */}
      <section aria-label="Task summary metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-500">{card.label}</p>
                <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${card.accent}`}>
                  <Icon className="h-5 w-5" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
                {loading ? '—' : card.value}
              </p>
            </div>
          );
        })}
      </section>

      {/* Progress overview bar */}
      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Overall Completion</h2>
            <p className="text-xs text-slate-500">
              {stats.completedTasks} of {stats.totalTasks} tasks completed
              {stats.overdueTasks > 0 ? ` · ${stats.overdueTasks} overdue` : ''}
            </p>
          </div>
          <span className="text-sm font-semibold text-indigo-600">{completionPct}%</span>
        </div>
        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-indigo-600 transition-all duration-300"
            style={{ width: `${completionPct}%` }}
          />
        </div>
      </section>

      {/* Recent Tasks list */}
      <section className="mt-6 rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Recent Tasks</h2>
            <p className="text-xs text-slate-500">Latest created or updated items</p>
          </div>
          <Link
            to="/tasks"
            className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
          >
            View all tasks &rarr;
          </Link>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
            <SpinnerIcon className="h-5 w-5 text-indigo-600" />
            <span>Loading recent tasks...</span>
          </div>
        ) : recentTasks.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">No tasks yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Create your first task to start tracking progress.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              <PlusIcon className="h-4 w-4" />
              <span>Create First Task</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentTasks.map((task) => {
              const overdue = isTaskOverdue(task.due_date, task.status);
              return (
                <div
                  key={task.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {task.title}
                      </p>
                      <PriorityBadge priority={task.priority} />
                      <StatusBadge status={task.status} />
                    </div>
                    {task.description && (
                      <p className="mt-1 line-clamp-1 text-xs text-slate-500">
                        {task.description}
                      </p>
                    )}
                    <p
                      className={`mt-1 text-xs ${
                        overdue ? 'font-medium text-rose-600' : 'text-slate-400'
                      }`}
                    >
                      Due: {formatDueDate(task.due_date)}
                      {overdue ? ' (Overdue)' : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-center">
                    <select
                      aria-label={`Change status for ${task.title}`}
                      value={task.status}
                      disabled={updatingStatusId === task.id}
                      onChange={(e) => handleStatusChange(task.id, e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
                    >
                      <option value="Pending">Pending</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => openEditModal(task)}
                      aria-label={`Edit ${task.title}`}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800"
                    >
                      <EditIcon className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <TaskModal
        isOpen={modalOpen}
        task={editingTask}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSaveTask}
        submitting={saving}
      />
    </Layout>
  );
}
