import { useEffect, useRef, useState } from 'react';
import { attachmentsApi } from '../../api/attachments';
import type { OrderAttachment } from '../../api/attachments';
import { useAuth } from '../../context/AuthContext';
import { attachmentErrorMessage } from './attachmentErrors';

import './OrderAttachmentList.css';

type OrderAttachmentListProps = {
  orderId: number;
  attachments: OrderAttachment[];
  disabled?: boolean;
  onDelete?: (attachment: OrderAttachment) => void;
};

const previewTypes = new Set(['image/jpeg', 'image/png', 'application/pdf']);

const formatFileSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} КБ`
    : `${(bytes / (1024 * 1024)).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} МиБ`;

export default function OrderAttachmentList({
  orderId,
  attachments,
  disabled,
  onDelete,
}: OrderAttachmentListProps) {
  const { withAuth } = useAuth();
  const active = useRef<AbortController | null>(null);
  const [downloading, setDownloading] = useState<number>();
  const [error, setError] = useState('');

  useEffect(() => () => active.current?.abort(), []);

  async function openFile(attachment: OrderAttachment, preview = false) {
    if (active.current || disabled) return;
    const tab = preview ? window.open('about:blank', '_blank') : null;
    if (preview && !tab) {
      setError('Браузер заблокировал окно просмотра. Скачайте файл или разрешите открытие окон.');
      return;
    }
    if (tab) tab.opener = null;

    let navigated = false;
    const controller = new AbortController();
    active.current = controller;
    setDownloading(attachment.id);
    setError('');
    try {
      const file = await withAuth((token) =>
        attachmentsApi.download(token, orderId, attachment.id, controller.signal),
      );
      if (controller.signal.aborted) return;
      if (tab && !previewTypes.has(file.type)) {
        setError('Этот файл доступен для скачивания.');
        return;
      }
      const url = URL.createObjectURL(file);
      try {
        if (tab) {
          if (!tab.closed) {
            tab.location.replace(url);
            navigated = true;
          }
          return;
        }
        const link = document.createElement('a');
        link.href = url;
        link.download = attachment.name;
        document.body.append(link);
        try {
          link.click();
        } finally {
          link.remove();
        }
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
    } catch (reason) {
      if (!controller.signal.aborted) setError(attachmentErrorMessage(reason));
    } finally {
      if (tab && !navigated) tab.close();
      active.current = null;
      if (!controller.signal.aborted) setDownloading(undefined);
    }
  }

  return (
    <div className="order-file-content">
      {error && (
        <p className="form-message" role="alert">
          {error}
        </p>
      )}
      {attachments.length === 0 ? (
        <p className="order-file-empty">Вложения пока не добавлены.</p>
      ) : (
        <ul className="order-file-list">
          {attachments.map((attachment) => (
            <li className="order-file-item" key={attachment.id}>
              <div className="order-file-info">
                <strong className="order-file-name" title={attachment.name}>
                  {attachment.name}
                </strong>
                <span className="order-file-meta">
                  {attachment.mimeType} · {formatFileSize(attachment.size)} ·{' '}
                  {new Date(attachment.uploadedAt).toLocaleString('ru-RU')}
                </span>
              </div>
              <div className="order-file-actions">
                {previewTypes.has(attachment.mimeType) && (
                  <button
                    type="button"
                    className="order-file-action"
                    disabled={disabled || downloading !== undefined}
                    onClick={() => openFile(attachment, true)}
                    aria-label={`Просмотреть файл ${attachment.name}`}
                  >
                    Просмотреть
                  </button>
                )}
                <button
                  type="button"
                  className="order-file-action"
                  disabled={disabled || downloading !== undefined}
                  onClick={() => openFile(attachment)}
                  aria-label={
                    downloading === attachment.id ? undefined : `Скачать файл ${attachment.name}`
                  }
                >
                  {downloading === attachment.id ? 'Получение файла…' : 'Скачать'}
                </button>
                {onDelete && (
                  <button
                    type="button"
                    className="order-file-action order-file-delete"
                    disabled={disabled || downloading !== undefined}
                    onClick={() => onDelete(attachment)}
                    aria-label={`Удалить файл ${attachment.name}`}
                  >
                    Удалить
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
