import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cases } from './cases.ts';
type Row = { id: string; project: string; status: string; duration: number; error: string };
const root = fileURLToPath(new URL('../', import.meta.url));
const label: Record<string, string> = {
  passed: 'Выполнено',
  failed: 'Не выполнено',
  timedOut: 'Превышено время',
  skipped: 'Не проверено',
  interrupted: 'Прервано',
};
const escape = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
export function writePlan(rows: Row[] = [], result = 'Не запускалось') {
  const date = new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' });
  const allRows = Object.entries(cases).flatMap(([id, c]) => {
    const projects = id.startsWith('API')
      ? ['api']
      : ['chromium', 'firefox', 'mobile-chromium', 'mobile-firefox'];
    const runs = projects.map(
      (project) =>
        rows.find((r) => r.id === id && r.project === project) ?? {
          id,
          project,
          status: 'skipped',
          duration: 0,
          error: '',
        },
    );
    return runs.map((r) => [
      id,
      r.project,
      c.action,
      c.expected,
      `${label[r.status] ?? r.status}${r.duration ? ` (${(r.duration / 1000).toFixed(2)} с)` : ''}${r.error ? ': ' + r.error : ''}`,
    ]);
  });
  const columns = ['ID', 'Окружение', 'Действия', 'Ожидаемый результат', 'Фактический результат'];
  const meta = `Дата: ${date} (Москва). Результат запуска: ${result}. Выполнено ${rows.filter((r) => r.status === 'passed').length} из ${rows.length} запущенных проверок. Не запущенные сценарии отмечены отдельно.`;
  const md = `# Тест-план автосервиса АСА\n\n${meta}\n\nПредусловия: PostgreSQL 17+, Node.js 24, Go 1.26; зависимости frontend и playwright установлены. Запуск из playwright: npm test. Данные создаются автоматически в отдельной временной схеме, тестовое S3 хранится в памяти. Пароль тестовых сотрудников browserpass123. Подробности и ограничения — README.md.\n\n| ${columns.join(' | ')} |\n| ${columns.map(() => '---').join(' | ')} |\n${allRows.map((row) => '| ' + row.map((s) => s.replaceAll('|', '\\|').replaceAll('\n', '<br>')).join(' | ') + ' |').join('\n')}\n`;
  writeFileSync(resolve(root, 'TEST_PLAN.md'), md);
  mkdirSync(resolve(root, 'reports'), { recursive: true });
  writeFileSync(
    resolve(root, 'reports/test-plan.html'),
    `<!doctype html><html lang="ru"><meta charset="utf-8"><title>Тест-план АСА</title><style>body{font:14px Arial;margin:24px;color:#17233b}table{border-collapse:collapse;width:100%}td,th{border:1px solid #aeb8c9;padding:9px;vertical-align:top}th{background:#e8eef8}td:last-child{min-width:130px}pre{white-space:pre-wrap}@media print{@page{size:A4 landscape;margin:10mm}body{margin:0;font-size:10px}thead{display:table-header-group}tr{break-inside:avoid}}</style><h1>Тест-план автосервиса АСА</h1><p>${escape(meta)}</p><p>Действия и ожидаемые результаты приведены для повторного выполнения. Данные автоматически создаются в изолированной тестовой схеме PostgreSQL; файловое хранилище — тестовое S3 в памяти. Инструкция запуска: playwright/README.md.</p><table><thead><tr>${columns.map((x) => `<th>${escape(x)}</th>`).join('')}</tr></thead><tbody>${allRows.map((row) => '<tr>' + row.map((s) => `<td>${escape(s).replaceAll('\n', '<br>')}</td>`).join('') + '</tr>').join('')}</tbody></table></html>`,
  );
}
