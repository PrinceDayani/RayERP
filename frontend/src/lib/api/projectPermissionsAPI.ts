import api from './api';

export interface ProjectPermission {
  _id: string;
  project: string;
  // ProjectPermission.user refs User, populated with 'name email'
  user: {
    _id: string;
    name: string;
    email: string;
  };
  permissions: string[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export const projectPermissionsAPI = {
  // Get all permissions for a project
  getProjectPermissions: async (projectId: string): Promise<ProjectPermission[]> => {
    const response = await api.get(`/projects/${projectId}/permissions`);
    return response.data.data;
  },

  // Set a user's permissions on a project (userId is a User id)
  setProjectPermissions: async (
    projectId: string,
    userId: string,
    permissions: string[]
  ): Promise<ProjectPermission> => {
    const response = await api.post(`/projects/${projectId}/permissions`, {
      userId,
      permissions
    });
    return response.data.data;
  },

  // Get a user's permissions on a project
  getUserProjectPermissions: async (
    projectId: string,
    userId: string
  ): Promise<string[]> => {
    const response = await api.get(`/projects/${projectId}/permissions/${userId}`);
    return response.data.data;
  },

  // Remove a user's permissions on a project
  removeProjectPermissions: async (
    projectId: string,
    userId: string
  ): Promise<void> => {
    await api.delete(`/projects/${projectId}/permissions/${userId}`);
  },

  // Set permissions for several users, keyed by User id
  bulkSetPermissions: async (
    projectId: string,
    permissions: { [userId: string]: string[] }
  ): Promise<void> => {
    const promises = Object.entries(permissions).map(([userId, perms]) =>
      projectPermissionsAPI.setProjectPermissions(projectId, userId, perms)
    );
    await Promise.all(promises);
  }
};

export default projectPermissionsAPI;
