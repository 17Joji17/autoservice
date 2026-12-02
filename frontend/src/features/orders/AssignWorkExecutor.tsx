import type { ApiOrderWork } from '../../api/orders';

type AssignWorkExecutorProps = {
  orderId: number;
  work: Pick<ApiOrderWork, 'id' | 'mechanicId'>;
  mechanics: { id: number; name: string }[];
  onAssign: (mechanicId: number | null) => void;
  disabled?: boolean;
};

function AssignWorkExecutor({
  orderId,
  work,
  mechanics,
  onAssign,
  disabled = false,
}: AssignWorkExecutorProps) {
  const inputId = `mechanic-${orderId}-${work.id}`;

  return (
    <div className="work-executor">
      <label htmlFor={inputId}>Исполнитель</label>

      <select
        id={inputId}
        className="appointment-select"
        value={work.mechanicId ?? ''}
        disabled={disabled}
        onChange={(event) => {
          const value = event.target.value;

          onAssign(value === '' ? null : Number(value));
        }}
      >
        <option value="">Не назначен</option>

        {work.mechanicId != null &&
          !mechanics.some((mechanic) => mechanic.id === work.mechanicId) && (
            <option value={work.mechanicId}>Механик №{work.mechanicId}</option>
          )}

        {mechanics.map((mechanic) => (
          <option key={mechanic.id} value={mechanic.id}>
            {mechanic.name}
          </option>
        ))}
      </select>
    </div>
  );
}

export default AssignWorkExecutor;
