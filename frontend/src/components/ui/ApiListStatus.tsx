import Button from './Button';

type ApiListStatusProps = {
  loading: boolean;
  error: string;
  retry: () => void;
  disabled?: boolean;
};
export default function ApiListStatus({ loading, error, retry, disabled }: ApiListStatusProps) {
  if (loading)
    return (
      <div className="request-state" role="status">
        <span className="spinner" aria-hidden="true" />
        Загружаем данные…
      </div>
    );
  if (!error) return null;
  return (
    <div className="request-state">
      <p className="form-message" role="alert">
        {error}
      </p>
      <Button variant="outline" onClick={retry} disabled={disabled}>
        Повторить загрузку
      </Button>
    </div>
  );
}
