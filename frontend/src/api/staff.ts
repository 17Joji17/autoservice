import type { RegistrationInput, Role, User } from './auth';
import { apiRequest } from './client';

export type StaffRole = Exclude<Role, 'client'>;
export type StaffMember = User & { role: StaffRole };
export type Mechanic = StaffMember & { role: 'mechanic' };
export type StaffInput = RegistrationInput & { role: StaffRole };

export const staffApi = {
  update: (token: string, id: number, body: Omit<StaffInput, 'password'> & { isActive: boolean }) =>
    apiRequest<StaffMember>(`/staff/${id}`, { method: 'PATCH', token, body }),
  list: (token: string, signal: AbortSignal) =>
    apiRequest<StaffMember[]>('/staff', { token, signal }),
  listMechanics: (token: string, signal: AbortSignal) =>
    apiRequest<Mechanic[]>('/staff?role=mechanic', { token, signal }),
  create: (token: string, body: StaffInput) =>
    apiRequest<StaffMember>('/staff', { method: 'POST', token, body }),
};
