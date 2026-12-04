import { apiRequest } from './client';

export type Role = 'client' | 'master' | 'mechanic' | 'admin' | 'manager';

export type ProfileInput = {
  name: string;
  email: string;
  phone: string;
};

export type User = ProfileInput & { id: number; role: Role; isActive?: boolean };
export type Credentials = { email: string; password: string };
export type RegistrationInput = ProfileInput & { password: string };

type LoginResponse = { accessToken: string; tokenType: 'Bearer'; user: User };

export const authApi = {
  register: (body: RegistrationInput) =>
    apiRequest<User>('/auth/register', { method: 'POST', body }),
  login: (body: Credentials) => apiRequest<LoginResponse>('/auth/login', { method: 'POST', body }),
  getProfile: (token: string, signal: AbortSignal) => apiRequest<User>('/me', { token, signal }),
  updateProfile: (token: string, body: ProfileInput) =>
    apiRequest<User>('/me', { method: 'PATCH', token, body }),
};
