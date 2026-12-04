import { Badge } from '../../components/ui/Workspace';
import { useState } from 'react';
import type { ApiOrder, OrderLineInput, OrderStatusUpdate } from '../../api/orders';
import type { Mechanic } from '../../api/staff';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import AddOrderPartForm from './AddOrderPartForm';
import AddOrderWorkForm from './AddOrderWorkForm';
import AssignWorkExecutor from './AssignWorkExecutor';
import OrderAttachmentsPanel from './OrderAttachmentsPanel';
import OrderPricingSummary from './OrderPricingSummary';
import {
  canAssignWork,
  canChangeServerOrderStatus,
  orderStatusLabels,
  workStatusLabels,
} from './receptionOrders';
import type { OrderAttachment } from '../../api/attachments';

type ReceptionOrderCardProps = {
  order: ApiOrder;
  mechanics: Mechanic[];
  mechanicsUnavailable: boolean;
  disabled: boolean;
  feedback?: { text: string; error?: boolean };
  onUpload: (files: File[]) => Promise<boolean>;
  onDelete: (attachment: OrderAttachment) => void;
  onRefresh: () => void;
  onStatus: (status: OrderStatusUpdate) => void;
  onAddLine: (kind: 'work' | 'part', input: OrderLineInput) => Promise<boolean>;
  onAssign: (workId: number, mechanicId: number | null) => void;
};

const money = (value: number) => `${value.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ₽`;

export default function ReceptionOrderCard({
  order,
  mechanics,
  mechanicsUnavailable,
  disabled,
  feedback,
  onUpload,
  onDelete,
  onRefresh,
  onStatus,
  onAddLine,
  onAssign,
}: ReceptionOrderCardProps) {
  const [adding, setAdding] = useState<'work' | 'part' | null>(null);
  const canEditItems = order.status === 'created' || order.status === 'in_progress';
  const canComplete = canChangeServerOrderStatus(order, 'completed');

  async function saveLine(kind: 'work' | 'part', line: OrderLineInput) {
    if (await onAddLine(kind, line)) setAdding(null);
  }

  return (
    <Card>
      <div className="reception-appointment">
        <div className="reception-appointment-heading">
          <div>
            <h3>Заказ №{order.id}</h3>
            <p>На основании записи №{order.appointmentId}</p>
          </div>
          <Badge status={order.status}>{orderStatusLabels[order.status]}</Badge>
        </div>

        <div className="reception-status-controls">
          <h4>Управление статусом</h4>
          <div className="reception-status-buttons">
            {canChangeServerOrderStatus(order, 'in_progress') && (
              <Button disabled={disabled} onClick={() => onStatus('in_progress')}>
                Начать работу
              </Button>
            )}
            {order.status === 'in_progress' && (
              <Button disabled={disabled || !canComplete} onClick={() => onStatus('completed')}>
                Завершить заказ
              </Button>
            )}
            {canChangeServerOrderStatus(order, 'cancelled') && (
              <Button variant="danger" disabled={disabled} onClick={() => onStatus('cancelled')}>
                Отменить заказ
              </Button>
            )}
            <Button variant="secondary" disabled={disabled} onClick={onRefresh}>
              Обновить заказ
            </Button>
          </div>
          {order.status === 'in_progress' && !canComplete && (
            <p>Заказ можно завершить после выполнения всех работ.</p>
          )}
          {feedback && (
            <p className="form-message" role={feedback.error ? 'alert' : 'status'}>
              {feedback.text}
            </p>
          )}
        </div>

        <div className="reception-appointment-info">
          <p>
            <strong>Клиент:</strong> {order.clientName}
          </p>
          <p>
            <strong>Автомобиль:</strong> {order.vehicleName} — {order.licensePlate}
          </p>
          <p>
            <strong>Услуга:</strong> {order.serviceName}
          </p>
          <p>
            <strong>Дата создания:</strong>{' '}
            {new Date(order.createdAt).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })}
          </p>
        </div>

        <div className="reception-problem">
          <h4>Описание неисправности</h4>
          <p>{order.problemDescription || 'Описание отсутствует'}</p>
        </div>
        <div className="reception-order-works">
          <h4>Выполняемые работы</h4>
          {order.works.length === 0 ? (
            <p>Работы ещё не добавлены.</p>
          ) : (
            <>
              <div className="reception-works-list">
                {order.works.map((work) => (
                  <div className="reception-work-item" key={work.id}>
                    <div className="reception-work-content">
                      <strong>{work.name}</strong>
                      <p>
                        {workStatusLabels[work.status]}
                        {work.isBaseService && ' · Базовая услуга'}
                      </p>
                      <p>
                        {work.quantity} шт. × {money(work.unitPrice)}
                      </p>
                      <AssignWorkExecutor
                        orderId={order.id}
                        work={work}
                        mechanics={mechanics}
                        onAssign={(mechanicId) => onAssign(work.id, mechanicId)}
                        disabled={
                          disabled ||
                          mechanicsUnavailable ||
                          !canAssignWork(order.status, work.status)
                        }
                      />
                    </div>
                    <strong>{money(work.quantity * work.unitPrice)}</strong>
                  </div>
                ))}
              </div>
              <div className="reception-works-total">
                <strong>Стоимость работ:</strong>
                <strong>{money(order.worksTotal)}</strong>
              </div>
            </>
          )}
          {canEditItems && (
            <Button
              variant="secondary"
              disabled={disabled}
              onClick={() => setAdding(adding === 'work' ? null : 'work')}
            >
              {adding === 'work' ? 'Закрыть форму' : '+ Добавить работу'}
            </Button>
          )}
          {canEditItems && adding === 'work' && (
            <AddOrderWorkForm
              disabled={disabled}
              onSave={(line) => saveLine('work', line)}
              onCancel={() => setAdding(null)}
            />
          )}
        </div>

        <div className="reception-order-works">
          <h4>Используемые запчасти</h4>
          {order.parts.length === 0 ? (
            <p>Запчасти ещё не добавлены.</p>
          ) : (
            <div className="reception-works-list">
              {order.parts.map((part) => (
                <div className="reception-work-item" key={part.id}>
                  <div>
                    <strong>{part.name}</strong>
                    <p>
                      {part.quantity} шт. × {money(part.unitPrice)}
                    </p>
                  </div>
                  <strong>{money(part.quantity * part.unitPrice)}</strong>
                </div>
              ))}
            </div>
          )}
          {canEditItems && (
            <Button
              variant="secondary"
              disabled={disabled}
              onClick={() => setAdding(adding === 'part' ? null : 'part')}
            >
              {adding === 'part' ? 'Закрыть форму' : '+ Добавить запчасть'}
            </Button>
          )}
          {canEditItems && adding === 'part' && (
            <AddOrderPartForm
              disabled={disabled}
              onSave={(line) => saveLine('part', line)}
              onCancel={() => setAdding(null)}
            />
          )}
        </div>

        <OrderAttachmentsPanel
          order={order}
          disabled={disabled}
          onUpload={onUpload}
          onDelete={onDelete}
        />
        <OrderPricingSummary order={order} />
      </div>
    </Card>
  );
}
