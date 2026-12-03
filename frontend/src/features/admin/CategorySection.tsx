import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { serviceCategoriesApi, type ServiceCategory } from '../../api/adminCatalog';
import { ApiError, apiErrorMessage } from '../../api/client';
import ApiListStatus from '../../components/ui/ApiListStatus';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Input from '../../components/ui/Input';
import Textarea from '../../components/ui/Textarea';
import { Table, TableCell } from '../../components/ui/Workspace';
import { useAuth } from '../../context/AuthContext';
import { useApiList } from '../../hooks/useApiList';
import { usePendingAction } from '../../hooks/usePendingAction';

const schema = z.object({
  name: z
    .string()
    .trim()
    .refine(
      (value) => [...value].length >= 2 && [...value].length <= 80,
      'Введите от 2 до 80 символов.',
    ),
  description: z
    .string()
    .trim()
    .refine((value) => [...value].length <= 500, 'Введите не более 500 символов.'),
});

export default function CategorySection({
  list,
  onSaved,
}: {
  list: ReturnType<typeof useApiList<ServiceCategory>>;
  onSaved: () => void;
}) {
  const { withAuth } = useAuth();
  const action = usePendingAction();
  const [form, setForm] = useState<ServiceCategory | 'create'>();
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean }>();
  const {
    register,
    reset,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
  });

  function openForm(category: ServiceCategory | 'create') {
    reset(
      category === 'create'
        ? { name: '', description: '' }
        : {
            name: category.name,
            description: category.description,
          },
    );
    setFeedback(undefined);
    setForm(category);
  }

  function save(values: z.infer<typeof schema>) {
    if (!form) return;
    return action.run(async () => {
      setFeedback(undefined);
      try {
        const saved = await withAuth((token) =>
          form === 'create'
            ? serviceCategoriesApi.create(token, values)
            : serviceCategoriesApi.update(token, form.id, values),
        );
        list.setItems((items) =>
          [...items.filter(({ id }) => id !== saved.id), saved].sort((a, b) =>
            a.name.localeCompare(b.name, 'ru'),
          ),
        );
        onSaved();
        setFeedback({ message: 'Раздел сохранён.' });
        setForm(undefined);
      } catch (error) {
        setFeedback({
          message:
            error instanceof ApiError && error.status === 409
              ? 'Раздел с таким названием уже существует.'
              : apiErrorMessage(error),
          error: true,
        });
      }
    });
  }

  return (
    <section className="admin-section">
      <div className="admin-section-heading">
        <h2>Разделы каталога</h2>
        <Button
          disabled={list.loading || Boolean(list.error) || action.pending}
          onClick={() => openForm('create')}
        >
          Добавить раздел
        </Button>
      </div>
      <ApiListStatus {...list} disabled={action.pending} />
      {form && (
        <Card>
          <form className="admin-service-form" onSubmit={handleSubmit(save)} noValidate>
            <h3>{form === 'create' ? 'Новый раздел' : 'Редактирование раздела'}</h3>
            <Input
              label="Название раздела"
              error={errors.name?.message}
              disabled={action.pending}
              {...register('name')}
            />
            <Textarea
              label="Описание раздела"
              error={errors.description?.message}
              disabled={action.pending}
              {...register('description')}
            />
            <div className="admin-form-actions">
              <Button type="submit" loading={action.pending} disabled={action.pending}>
                Сохранить
              </Button>
              <Button
                variant="secondary"
                disabled={action.pending}
                onClick={() => setForm(undefined)}
              >
                Отмена
              </Button>
            </div>
          </form>
        </Card>
      )}
      {feedback && (
        <p className="form-message" role={feedback.error ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}
      {!list.loading &&
        !list.error &&
        (list.items.length ? (
          <Table label="Разделы каталога" headers={['Название', 'Описание', 'Действия']}>
            {list.items.map((category) => (
              <tr role="row" key={category.id}>
                <TableCell label="Название">{category.name}</TableCell>
                <TableCell label="Описание">{category.description || '—'}</TableCell>
                <TableCell label="Действия">
                  <Button
                    variant="outline"
                    disabled={action.pending}
                    onClick={() => openForm(category)}
                  >
                    Редактировать
                  </Button>
                </TableCell>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="empty-state">Разделов пока нет.</p>
        ))}
    </section>
  );
}
