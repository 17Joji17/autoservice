import { apiRequest } from './client';

export type OrderAttachment = {
  id: number;
  name: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
};

const path = (orderId: number) => `/orders/${orderId}/attachments`;

export const attachmentsApi = {
  upload(token: string, orderId: number, file: File) {
    const body = new FormData();
    body.append('file', file);
    return apiRequest<OrderAttachment>(path(orderId), { method: 'POST', token, body });
  },
  download: (token: string, orderId: number, attachmentId: number, signal?: AbortSignal) =>
    apiRequest(`${path(orderId)}/${attachmentId}`, { token, responseType: 'blob', signal }),
  remove: (token: string, orderId: number, attachmentId: number) =>
    apiRequest<void>(`${path(orderId)}/${attachmentId}`, { method: 'DELETE', token }),
};
