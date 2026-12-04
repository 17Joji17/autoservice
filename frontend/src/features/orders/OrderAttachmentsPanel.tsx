import { useState } from 'react';
import type { ChangeEvent } from 'react';
import type { OrderAttachment } from '../../api/attachments';
import type { ApiOrder } from '../../api/orders';
import OrderAttachmentList from './OrderAttachmentList';
import { MAX_ATTACHMENTS_PER_ORDER, selectAttachments } from './attachmentValidation';
import './OrderAttachmentsPanel.css';

type OrderAttachmentsPanelProps = {
  order: Pick<ApiOrder, 'id' | 'status' | 'attachments'>;
  disabled: boolean;
  onUpload: (files: File[]) => Promise<boolean>;
  onDelete: (attachment: OrderAttachment) => void;
};

export default function OrderAttachmentsPanel({
  order,
  disabled,
  onUpload,
  onDelete,
}: OrderAttachmentsPanelProps) {
  const [validationError, setValidationError] = useState('');
  const [uploading, setUploading] = useState(false);
  const { attachments } = order;
  const isEditable = order.status === 'created' || order.status === 'in_progress';
  const canAttach = isEditable && attachments.length < MAX_ATTACHMENTS_PER_ORDER;
  const busy = disabled || uploading;

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!canAttach || busy || files.length === 0) return;
    const { accepted, errors } = selectAttachments(files, attachments.length);
    setValidationError(errors.join('. '));
    if (accepted.length === 0) return;
    setUploading(true);
    try {
      await onUpload(accepted);
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="order-attachments-panel">
      <div className="order-attachments-heading">
        <h4>Фотографии и документы</h4>
        <span>
          Прикреплено: {attachments.length}/{MAX_ATTACHMENTS_PER_ORDER}
        </span>
      </div>
      <OrderAttachmentList
        orderId={order.id}
        attachments={attachments}
        disabled={busy}
        onDelete={onDelete}
      />
      {canAttach && (
        <div className="order-attachments-upload">
          <label htmlFor={`order-attachments-input-${order.id}`}>Прикрепить файлы</label>
          <input
            id={`order-attachments-input-${order.id}`}
            type="file"
            multiple
            accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
            disabled={busy}
            onChange={handleFileChange}
          />
          <p className="order-attachments-muted">
            JPEG, PNG, PDF. До 10 МиБ на файл, не больше 10 файлов в заказе.
          </p>
        </div>
      )}
      {!isEditable && (
        <p className="order-attachments-muted">
          Загрузка новых файлов доступна в открытом заказе. Ошибочные файлы можно удалить.
        </p>
      )}
      {isEditable && !canAttach && (
        <p className="order-attachments-muted">Достигнут лимит вложений.</p>
      )}
      {uploading && (
        <p role="status" className="order-attachments-muted">
          Загрузка файлов…
        </p>
      )}
      {validationError && (
        <p role="alert" className="order-attachments-error">
          {validationError}
        </p>
      )}
    </section>
  );
}
