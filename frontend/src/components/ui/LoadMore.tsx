import Button from './Button';

type LoadMoreProps = {
  hasMore: boolean;
  loadingMore: boolean;
  moreError: string;
  loadMore: () => void;
  disabled?: boolean;
  label?: string;
};

export default function LoadMore({
  hasMore,
  loadingMore,
  moreError,
  loadMore,
  disabled,
  label = 'Показать ещё',
}: LoadMoreProps) {
  if (!hasMore) return null;
  return (
    <div className="request-state">
      {moreError && (
        <p className="form-message" role="alert">
          {moreError}
        </p>
      )}
      <Button
        variant="outline"
        loading={loadingMore}
        disabled={disabled || loadingMore}
        onClick={loadMore}
      >
        {moreError ? 'Повторить загрузку' : label}
      </Button>
    </div>
  );
}
