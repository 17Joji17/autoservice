import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import Button from './Button';
import { Badge, SectionTabs, Table, TableCell } from './Workspace';

describe('workspace controls', () => {
  it('disables a loading action while preserving its name', () => {
    const markup = renderToStaticMarkup(
      <Button type="submit" loading>
        Сохранить
      </Button>,
    );
    expect(markup).toContain('disabled=""');
    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain('Сохранить');
  });

  it('links to workspace sections and identifies the current section', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <SectionTabs
          label="Приёмка"
          path="/master"
          active="orders"
          items={[
            ['appointments', 'Записи'],
            ['orders', 'Заказы'],
          ]}
        />
      </MemoryRouter>,
    );
    expect(markup).toContain('href="/master"');
    expect(markup).toMatch(/aria-current="page"[^>]*href="\/master\?section=orders"/);
  });

  it('keeps table headers and the visible status label', () => {
    const markup = renderToStaticMarkup(
      <Table label="Заказы" headers={['Заказ', 'Статус']}>
        <tr>
          <TableCell label="Заказ">№12</TableCell>
          <TableCell label="Статус">
            <Badge status="completed">Завершён</Badge>
          </TableCell>
        </tr>
      </Table>,
    );
    expect(markup).toContain('scope="col"');
    expect(markup).toContain('class="table-cell-label" aria-hidden="true">Статус');
    expect(markup).toContain('data-status="completed">Завершён');
  });
});
