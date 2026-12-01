import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Edit3,
  FileText,
  Plus,
  Trash2,
} from 'lucide-react';
import { useMindgrove } from '../context/MindgroveContext';
import {
  formatRelativeDue,
  formatShortDate,
  getTaskTimingStatus,
  type TaskTimingStatus,
} from '../lib/api';
import {
  KNOWLEDGE_CATEGORIES,
  type KnowledgeCategory,
  type TaskItem,
  type TaskPriority,
} from '../types/mindgrove';

export const TasksDeadlinesView: React.FC = () => {
  const {
    workspace,
    createTask,
    updateTask,
    deleteTask,
    setViewingMemoryId,
    requestConfirm,
  } = useMindgrove();

  const [filter, setFilter] = useState<'all' | TaskTimingStatus>('all');
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [category, setCategory] = useState<KnowledgeCategory>('Tasks');
  const [dueLocal, setDueLocal] = useState('');
  const [sourceMemoryId, setSourceMemoryId] = useState('');
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDueLocal, setEditDueLocal] = useState('');
  const [editPriority, setEditPriority] = useState<TaskPriority>('Medium');

  const tasks = workspace?.tasks || [];
  const memories = workspace?.memories || [];
  const windowHours = workspace?.preferences.notifications.approachingWindowHours || 72;

  const counts = useMemo(() => {
    const map = { all: tasks.length, overdue: 0, approaching: 0, upcoming: 0, completed: 0 };
    for (const t of tasks) {
      map[getTaskTimingStatus(t, windowHours)]++;
    }
    return map;
  }, [tasks, windowHours]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (filter === 'all') return true;
      return getTaskTimingStatus(t, windowHours) === filter;
    });
  }, [tasks, filter, windowHours]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await createTask({
      title: title.trim(),
      description: description.trim(),
      category,
      priority,
      dueDate: dueLocal ? new Date(dueLocal).toISOString() : null,
      sourceMemoryId: sourceMemoryId || null,
    });
    setTitle('');
    setDescription('');
    setDueLocal('');
    setSourceMemoryId('');
    setCreating(false);
  };

  const startEdit = (task: TaskItem) => {
    setEditingTaskId(task.id);
    setEditTitle(task.title);
    setEditPriority(task.priority);
    setEditDueLocal(task.dueDate ? new Date(task.dueDate).toISOString().slice(0, 16) : '');
  };

  const saveEdit = async (taskId: string) => {
    await updateTask(taskId, {
      title: editTitle.trim(),
      priority: editPriority,
      dueDate: editDueLocal ? new Date(editDueLocal).toISOString() : null,
    });
    setEditingTaskId(null);
  };

  const statusStyle = (status: TaskTimingStatus) => {
    switch (status) {
      case 'overdue':
        return {
          border: 'border-[#FF5C7A]/45',
          badge: 'bg-[#FF5C7A]/18 text-[#FF5C7A]',
          label: 'Overdue',
        };
      case 'approaching':
        return {
          border: 'border-[#FFC66D]/45',
          badge: 'bg-[#FFC66D]/18 text-[#FFC66D]',
          label: 'Approaching',
        };
      case 'completed':
        return {
          border: 'border-[#55D6A5]/35',
          badge: 'bg-[#55D6A5]/18 text-[#55D6A5]',
          label: 'Completed',
        };
      default:
        return {
          border: 'border-[#755B91]/30',
          badge: 'bg-[#211831] text-[#C4B8D8]',
          label: 'Upcoming',
        };
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F7F2FF] sm:text-3xl">Task Manager</h1>
          <p className="mt-1 text-sm text-[#C4B8D8]">
            Manage action items linked to your Mindgrove knowledge sources with live deadline
            status tracking.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-4 py-2.5 text-xs font-semibold text-[#F7F2FF] shadow-[0_0_20px_rgba(168,85,247,0.3)]"
        >
          <Plus className="h-4 w-4" />
          New Task
        </button>
      </div>

      {/* Status Filter Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {(
          [
            { id: 'all', label: 'All Tasks', color: '#F7F2FF' },
            { id: 'overdue', label: 'Overdue', color: '#FF5C7A' },
            { id: 'approaching', label: 'Approaching', color: '#FFC66D' },
            { id: 'upcoming', label: 'Upcoming', color: '#C084FC' },
            { id: 'completed', label: 'Completed', color: '#55D6A5' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`mg-glass rounded-2xl p-3.5 text-left transition ${
              filter === tab.id ? 'border-[#45DDF5]/50 ring-1 ring-[#45DDF5]/35' : ''
            }`}
          >
            <div className="text-xs text-[#9185A5]">{tab.label}</div>
            <div className="mt-1 text-2xl font-bold tabular-nums" style={{ color: tab.color }}>
              {counts[tab.id]}
            </div>
          </button>
        ))}
      </div>

      {creating && (
        <form onSubmit={handleCreate} className="mg-glass-elevated space-y-4 rounded-3xl p-5">
          <h2 className="text-base font-bold text-[#F7F2FF]">Create New Task</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Task title"
              className="rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
            />
            <input
              type="datetime-local"
              value={dueLocal}
              onChange={(e) => setDueLocal(e.target.value)}
              className="rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
            >
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as KnowledgeCategory)}
              className="rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
            >
              {KNOWLEDGE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={sourceMemoryId}
              onChange={(e) => setSourceMemoryId(e.target.value)}
              className="rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
            >
              <option value="">No linked memory</option>
              {memories.map((m) => (
                <option key={m.id} value={m.id}>
                  Link: {m.title}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional context or notes"
            className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] p-3 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-4 py-2 text-xs font-medium text-[#C4B8D8]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-[#F7F2FF]"
            >
              Save Task
            </button>
          </div>
        </form>
      )}

      {filteredTasks.length === 0 ? (
        <div className="mg-glass rounded-3xl p-10 text-center text-sm text-[#9185A5]">
          No tasks in this view. Create a task manually or confirm AI-detected deadlines from Smart
          Deadlines.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTasks.map((task) => {
            const timing = getTaskTimingStatus(task, windowHours);
            const styles = statusStyle(timing);
            const isEditing = editingTaskId === task.id;

            return (
              <div
                key={task.id}
                className={`mg-glass rounded-2xl border p-4 transition ${styles.border}`}
              >
                {isEditing ? (
                  <div className="grid gap-3 sm:grid-cols-12">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3 py-2 text-sm text-[#F7F2FF] sm:col-span-5"
                    />
                    <input
                      type="datetime-local"
                      value={editDueLocal}
                      onChange={(e) => setEditDueLocal(e.target.value)}
                      className="rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3 py-2 text-xs text-[#F7F2FF] sm:col-span-4"
                    />
                    <select
                      value={editPriority}
                      onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
                      className="rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3 py-2 text-xs text-[#F7F2FF] sm:col-span-3"
                    >
                      <option value="Critical">Critical</option>
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                    <div className="flex justify-end gap-2 sm:col-span-12">
                      <button
                        type="button"
                        onClick={() => setEditingTaskId(null)}
                        className="rounded-lg border border-[#755B91]/35 px-3 py-1.5 text-xs text-[#C4B8D8]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEdit(task.id)}
                        className="rounded-lg bg-[#7C3AED] px-3 py-1.5 text-xs font-semibold text-[#F7F2FF]"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => updateTask(task.id, { completed: !task.completed })}
                        className="mt-0.5 text-[#C4B8D8] transition hover:text-[#55D6A5]"
                        aria-label={task.completed ? 'Mark incomplete' : 'Mark complete'}
                      >
                        {task.completed ? (
                          <CheckCircle2 className="h-5 w-5 text-[#55D6A5]" />
                        ) : (
                          <Circle className="h-5 w-5" />
                        )}
                      </button>

                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-sm font-semibold ${
                              task.completed ? 'text-[#9185A5] line-through' : 'text-[#F7F2FF]'
                            }`}
                          >
                            {task.title}
                          </span>
                          <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${styles.badge}`}>
                            {styles.label}
                          </span>
                          <span className="rounded-md bg-[#100B1C] px-2 py-0.5 text-[11px] text-[#C4B8D8]">
                            {task.priority}
                          </span>
                        </div>

                        {task.description && (
                          <p className="mt-1 text-xs leading-relaxed text-[#C4B8D8]">
                            {task.description}
                          </p>
                        )}

                        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[#9185A5]">
                          <span>
                            {formatRelativeDue(task.dueDate)} ({formatShortDate(task.dueDate)})
                          </span>
                          {task.sourceMemoryId && (
                            <button
                              type="button"
                              onClick={() => setViewingMemoryId(task.sourceMemoryId!)}
                              className="inline-flex items-center gap-1 text-[#C084FC] hover:underline"
                            >
                              <FileText className="h-3 w-3" />
                              {task.sourceLabel || 'Linked Source'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEdit(task)}
                        className="rounded-lg p-1.5 text-[#9185A5] transition hover:bg-white/5 hover:text-[#F7F2FF]"
                        aria-label={`Edit ${task.title}`}
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          requestConfirm({
                            title: 'Delete task?',
                            description: `Remove "${task.title}" from Task Manager?`,
                            confirmLabel: 'Delete Task',
                            danger: true,
                            onConfirm: () => deleteTask(task.id),
                          })
                        }
                        className="rounded-lg p-1.5 text-[#9185A5] transition hover:bg-[#FF5C7A]/12 hover:text-[#FF5C7A]"
                        aria-label={`Delete ${task.title}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
