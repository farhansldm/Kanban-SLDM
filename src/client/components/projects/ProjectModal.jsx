import React, { useEffect, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import {
  AREA_LABEL_PRESETS,
  LIMITS,
  WORK_AREAS,
} from '../../../shared/constants.js';
import { Modal } from '../ui/Modal.jsx';

export function ProjectModal({
  isOpen,
  editingProject = null,
  isSubmitting = false,
  error = null,
  onClose,
  onSubmitProject,
}) {
  const [title, setTitle] = useState('');
  const [area, setArea] = useState('Websites');
  const [description, setDescription] = useState('');
  const [labels, setLabels] = useState([]);
  const [customLabelInput, setCustomLabelInput] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (editingProject) {
      setTitle(editingProject.title || '');
      setArea(editingProject.area || 'Websites');
      setDescription(editingProject.description || '');
      setLabels(editingProject.labels || []);
    } else {
      setTitle('');
      setArea('Websites');
      setDescription('');
      setLabels([]);
    }
    setCustomLabelInput('');
  }, [isOpen, editingProject]);

  const toggleLabel = (lbl) => {
    const exists = labels.some((item) => item.toLowerCase() === lbl.toLowerCase());
    if (exists) {
      setLabels(labels.filter((item) => item.toLowerCase() !== lbl.toLowerCase()));
    } else if (labels.length < LIMITS.PROJECT_LABELS_MAX_COUNT) {
      setLabels([...labels, lbl]);
    }
  };

  const handleAddCustomLabel = () => {
    const clean = customLabelInput.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    if (!labels.some((item) => item.toLowerCase() === clean.toLowerCase())) {
      if (labels.length < LIMITS.PROJECT_LABELS_MAX_COUNT) {
        setLabels([...labels, clean.slice(0, LIMITS.PROJECT_LABEL_MAX_LEN)]);
      }
    }
    setCustomLabelInput('');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSubmitProject({
      title: title.trim(),
      area,
      description: description.trim(),
      labels,
    });
  };

  const areaPresets = AREA_LABEL_PRESETS[area] || [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      title={editingProject ? 'Edit Project' : 'New Project'}
      subtitle="A project belongs to one work area. Its platform or channel labels appear on its task cards."
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="project-modal-form"
            disabled={isSubmitting || !title.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            {isSubmitting
              ? 'Saving…'
              : editingProject
                ? 'Save Project'
                : 'Create Project'}
          </button>
        </>
      }
    >
      <form id="project-modal-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
          >
            {error}
          </p>
        ) : null}

        <div>
          <label
            htmlFor="proj-title-input"
            className="block text-xs font-semibold text-slate-700"
          >
            Project Title <span className="text-rose-600">*</span>
          </label>
          <input
            id="proj-title-input"
            type="text"
            maxLength={LIMITS.PROJECT_TITLE_MAX}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Project name"
            required
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">
            Work Area <span className="text-rose-600">*</span>
          </label>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {WORK_AREAS.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setArea(item)}
                className={`rounded-lg border py-2 text-xs font-semibold transition-colors ${
                  area === item
                    ? 'border-blue-600 bg-blue-50 text-blue-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="proj-desc-input"
            className="block text-xs font-semibold text-slate-700"
          >
            Scope Summary (optional)
          </label>
          <textarea
            id="proj-desc-input"
            rows={2}
            maxLength={LIMITS.PROJECT_DESCRIPTION_MAX}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Brief deliverable summary or campaign channels covered…"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500"
          />
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-700">
            Platform &amp; Channel Labels ({area} presets)
          </span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {areaPresets.map((preset) => {
              const selected = labels.some(
                (item) => item.toLowerCase() === preset.toLowerCase()
              );
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => toggleLabel(preset)}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                    selected
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {selected ? <Check className="h-3 w-3" /> : null}
                  {preset}
                </button>
              );
            })}
          </div>

          {/* Custom Label Adder */}
          <div className="mt-2.5 flex gap-2">
            <input
              type="text"
              maxLength={LIMITS.PROJECT_LABEL_MAX_LEN}
              value={customLabelInput}
              onChange={(e) => setCustomLabelInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustomLabel();
                }
              }}
              placeholder="Add custom label…"
              aria-label="Add custom project label"
              className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
            />
            <button
              type="button"
              onClick={handleAddCustomLabel}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>

          {labels.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {labels.map((lbl) => (
                <span
                  key={lbl}
                  className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800 ring-1 ring-inset ring-blue-200"
                >
                  {lbl}
                  <button
                    type="button"
                    onClick={() => toggleLabel(lbl)}
                    className="rounded p-0.2 text-blue-600 hover:text-blue-900"
                    aria-label={`Remove label ${lbl}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
