import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import Button from './Button';
import Icon from './Icon';

export default function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="workspace-modal"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className="modal-heading">
        <h2 id={titleId}>{title}</h2>
        <Button variant="outline" aria-label="Закрыть" onClick={onClose}>
          <Icon name="close" />
        </Button>
      </header>
      <div className="modal-content">{children}</div>
    </dialog>
  );
}
