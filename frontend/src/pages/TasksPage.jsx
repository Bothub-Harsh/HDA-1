import { useCallback, useEffect, useState } from 'react';
import { getApiErrorMessage } from '../api/client';
import {
  createTask,
  deleteTask,
  fetchTasks,
  updateTask,
  updateTaskStatus,
} from '../api/taskApi';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  EditIcon,
  PlusIcon,
  SearchIcon,
  SpinnerIcon,
  TrashIcon,
} from '../components/Icons';
import { Layout } from '../components/Layout';
import {
  formatDueDate,
  isTaskOverdue,
  PriorityBadge,
  StatusBadge,
} from '../components/StatusBadge';
import { TaskModal } from '../components/TaskModal';
import { useToast } from '../context/ToastContext';

const SORT_OPTIONS = [
  { value: 'created_at:desc', label: 'Newest First' },
  { value: 'updated_at:desc', label: 'Recently Updated' },
  { value: 'due_date:asc', label: 'Due Date (Earliest)' },
  { value: 'priority:desc', label: 'Priority (High to Low)' },
  { value: 'title:asc', label: 'Title (A-Z)' },
];

export function TasksPage() {
  const { showSuccess, showError } = useToast();

  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [sortOption, setSortOption] = useState('created_at:desc');

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [savingTask, setSavingTask] = useState(false);

  const [deletingTask, setDeletingTask] = useState(null);
  const [confirmDeleting, setConfirmDeleting] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const [sortBy, order] = sortOption.split(':');

    try {
      const data = await fetchTasks({
        search: debouncedSearch,
        status: statusFilter,
        priority: priorityFilter,
        sortBy,
        order,
      });
      setTasks(data.tasks || []);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to load tasks.');
      setLoadError(msg);
      showError(msg);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, priorityFilter, sortOption, showError]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  function openCreateModal() {
    setEditingTask(null);
    setTaskModalOpen(true);
  }

  function openEditModal(task) {
    setEditingTask(task);
    setTaskModalOpen(true);
  }

  async function handleSaveTask(payload) {
    setSavingTask(true);
    try {
      if (editingTask) {
        await updateTask(editingTask.id, payload);
        showSuccess('Task updated successfully.');
      } else {
        await createTask(payload);
        showSuccess('Task created successfully.');
      }
      setTaskModalOpen(false);
      await loadTasks();
    } catch (err) {
      showError(getApiErrorMessage(err, 'Unable to save task.'));
    } finally {
      setSavingTask(false);
    }
  }

  async function handleStatusChange(taskId, nextStatus) {
    setUpdatingStatusId(taskId);
    try {
      const updated = await updateTaskStatus(taskId, nextStatus);
      setTasks((prev) =>
        prev.map((item) => (item.id === taskId ? updated : item))
      );
      showSuccess(`Task marked as ${nextStatus}.`);
    } catch (err) {
      showError(getApiErrorMessage(err, 'Failed to update task status.'));
    } finally {
      setUpdatingStatusId(null);
    }
  }

  async function handleDeleteConfirm() {
    if (!deletingTask) return;
    setConfirmDeleting(true);
    try {
      await deleteTask(deletingTask.id);
      setTasks((prev) => prev.filter((item) => item.id !== deletingTask.id));
      showSuccess('Task deleted.');
      setDeletingTask(null);
    } catch (err) {
      showError(getApiErrorMessage(err, 'Failed to delete task.'));
    } finally {
      setConfirmDeleting(false);
    }
  }

  function resetFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('All');
    setPriorityFilter('All');
    setSortOption('created_at:desc');
  }

  const hasActiveFilters =
    Boolean(debouncedSearch) ||
    statusFilter !== 'All' ||
    priorityFilter !== 'All';

  return (
    <Layout
      title="My Tasks"
      subtitle={`${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} shown`}
      onNewTask={openCreateModal}
    >
      {/* Search & Filter Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search tasks"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search tasks by title or description..."
              className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              <option value="All">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              <option value="All">All Priorities</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Sort tasks"
              value={sortOption}
              onChange={(e) => setSortOption(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  Sort: {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
            <span>Showing filtered results</span>
            <button
              type="button"
              onClick={resetFilters}
              className="font-medium text-indigo-600 hover:text-indigo-700"
            >
              Clear all filters
            </button>
          </div>
        )}
      </section>

      {loadError && (
        <div className="mt-5 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadTasks}
            className="rounded-md bg-rose-100 px-3 py-1 font-medium text-rose-800 hover:bg-rose-200"
          >
            Retry
          </button>
        </div>
      )}

      {/* Task list */}
      <section className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500">
            <SpinnerIcon className="h-5 w-5 text-indigo-600" />
            <span>Loading tasks...</span>
          </div>
        ) : tasks.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-base font-semibold text-slate-800">
              {hasActiveFilters ? 'No matching tasks found' : 'Your task list is empty'}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {hasActiveFilters
                ? 'Try adjusting your search query or filter selections.'
                : 'Create a task to get started organizing your work.'}
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Reset Filters
              </button>
            ) : (
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                <PlusIcon className="h-4 w-4" />
                <span>Create Task</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-slate-200 text-left">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-5 py-3.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                      Task
                    </th>
                    <th className="px-4 py-3.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                      Status
                    </th>
                    <th className="px-4 py-3.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                      Priority
                    </th>
                    <th className="px-4 py-3.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                      Due Date
                    </th>
                    <th className="px-5 py-3.5 text-right text-xs font-semibold tracking-wide text-slate-500 uppercase">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {tasks.map((task) => {
                    const overdue = isTaskOverdue(task.due_date, task.status);
                    return (
                      <tr key={task.id} className="hover:bg-slate-50/70">
                        <td className="max-w-md px-5 py-4">
                          <p className="text-sm font-semibold text-slate-900">{task.title}</p>
                          {task.description && (
                            <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                              {task.description}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap">
                          <select
                            aria-label={`Status for ${task.title}`}
                            value={task.status}
                            disabled={updatingStatusId === task.id}
                            onChange={(e) => handleStatusChange(task.id, e.target.value)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
                          >
                            <option value="Pending">Pending</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Completed">Completed</option>
                          </select>
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap">
                          <PriorityBadge priority={task.priority} />
                        </td>
                        <td className="px-4 py-4 text-xs whitespace-nowrap">
                          <span className={overdue ? 'font-semibold text-rose-600' : 'text-slate-600'}>
                            {formatDueDate(task.due_date)}
                          </span>
                          {overdue && (
                            <span className="ml-1.5 rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-700">
                              Overdue
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(task)}
                              aria-label={`Edit ${task.title}`}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                            >
                              <EditIcon className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingTask(task)}
                              aria-label={`Delete ${task.title}`}
                              className="rounded-lg border border-slate-200 p-1.5 text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700"
                            >
                              <TrashIcon className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="divide-y divide-slate-200 md:hidden">
              {tasks.map((task) => {
                const overdue = isTaskOverdue(task.due_date, task.status);
                return (
                  <div key={task.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">{task.title}</h3>
                        {task.description && (
                          <p className="mt-1 text-xs text-slate-500">{task.description}</p>
                        )}
                      </div>
                      <PriorityBadge priority={task.priority} />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={task.status} />
                        <span
                          className={`text-xs ${
                            overdue ? 'font-medium text-rose-600' : 'text-slate-500'
                          }`}
                        >
                          {formatDueDate(task.due_date)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <select
                        aria-label={`Status for ${task.title}`}
                        value={task.status}
                        disabled={updatingStatusId === task.id}
                        onChange={(e) => handleStatusChange(task.id, e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                      >
                        <option value="Pending">Pending</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Completed">Completed</option>
                      </select>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(task)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <EditIcon className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingTask(task)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      <TaskModal
        isOpen={taskModalOpen}
        task={editingTask}
        onClose={() => setTaskModalOpen(false)}
        onSubmit={handleSaveTask}
        submitting={savingTask}
      />

      <ConfirmModal
        isOpen={Boolean(deletingTask)}
        title="Delete Task"
        message={`Are you sure you want to delete "${deletingTask?.title || ''}"? This action cannot be undone.`}
        confirmLabel="Delete Task"
        submitting={confirmDeleting}
        onCancel={() => setDeletingTask(null)}
        onConfirm={handleDeleteConfirm}
      />
    </Layout>
  );
}
