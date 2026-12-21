import React, { useState } from 'react';
import { projectsApi } from '../lib/api-client.js';
import { ProjectDirectory } from '../components/projects/ProjectDirectory.jsx';
import { ProjectModal } from '../components/projects/ProjectModal.jsx';

export function ProjectsPage({
  projects = [],
  isAdmin = false,
  onOpenProjectBoard,
  onWorkspaceMutated,
  onPushToast,
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState(null);
  const [busyProjectId, setBusyProjectId] = useState(null);

  const handleOpenCreate = () => {
    setEditingProject(null);
    setModalError(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (project) => {
    setEditingProject(project);
    setModalError(null);
    setModalOpen(true);
  };

  const handleSubmitProject = async (payload) => {
    setIsSubmitting(true);
    setModalError(null);
    try {
      if (editingProject) {
        await projectsApi.update(editingProject.id, { ...payload, expectedUpdatedAt: editingProject.updatedAt });
        onPushToast({
          tone: 'success',
          message: `Updated project "${payload.title}".`,
        });
      } else {
        await projectsApi.create(payload);
        onPushToast({
          tone: 'success',
          message: `Created project "${payload.title}".`,
        });
      }
      setModalOpen(false);
      await onWorkspaceMutated();
    } catch (err) {
      setModalError(err.message || 'Unable to save project.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleArchiveToggle = async (project, archived) => {
    if (!window.confirm(archived ? 'Archive this project and make its tasks read-only?'
      : 'Restore this project? Unfinished work owned by inactive staff will return to Pending without an owner.')) return;
    setBusyProjectId(project.id);
    try {
      await projectsApi.update(project.id, { archived, expectedUpdatedAt: project.updatedAt });
      await onWorkspaceMutated();
      onPushToast({
        tone: 'success',
        message: archived
          ? `Archived "${project.title}". Its cards are now read-only.`
          : `Restored "${project.title}".`,
      });
    } catch (err) {
      onPushToast({
        tone: 'error',
        title: archived ? 'Could not archive project' : 'Could not restore project',
        message: err.message,
      });
    } finally {
      setBusyProjectId(null);
    }
  };

  return (
    <>
      <ProjectDirectory
        projects={projects}
        isAdmin={isAdmin}
        busyProjectId={busyProjectId}
        onOpenProjectBoard={onOpenProjectBoard}
        onCreateProject={handleOpenCreate}
        onEditProject={handleOpenEdit}
        onArchiveProject={(proj) => handleArchiveToggle(proj, true)}
        onRestoreProject={(proj) => handleArchiveToggle(proj, false)}
      />

      <ProjectModal
        isOpen={modalOpen}
        editingProject={editingProject}
        isSubmitting={isSubmitting}
        error={modalError}
        onClose={() => setModalOpen(false)}
        onSubmitProject={handleSubmitProject}
      />
    </>
  );
}
