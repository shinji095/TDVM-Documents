import { apiPost } from './api-client';
import type { LoginResponse, RegisterResponse, RefreshResponse } from '../../types/api.types';

export const authApi = {
  register(email: string, username: string, password: string) {
    return apiPost<RegisterResponse>('/auth/register', { email, username, password });
  },

  login(email: string, password: string) {
    return apiPost<LoginResponse>('/auth/login', { email, password });
  },

  refresh(refreshToken: string) {
    return apiPost<RefreshResponse>('/auth/refresh', { refreshToken });
  },

  logout(refreshToken: string) {
    return apiPost<{ message: string }>('/auth/logout', { refreshToken });
  },
};
