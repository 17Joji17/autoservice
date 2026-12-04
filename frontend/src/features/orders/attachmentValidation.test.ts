import { describe, expect, it } from 'vitest';
import {
  validateAttachmentFile,
  selectAttachments,
  MAX_ATTACHMENT_SIZE,
} from './attachmentValidation';

const file = (name: string, type: string, size: number) => ({ name, type, size });

describe('проверка файлов для заказа (NFR-16)', () => {
  it('разрешает JPEG, PNG и PDF', () => {
    expect(validateAttachmentFile(file('photo.jpg', 'image/jpeg', 100))).toBeNull();
    expect(validateAttachmentFile(file('photo.PNG', 'image/png', 500))).toBeNull();
    expect(
      validateAttachmentFile(file('document.pdf', 'application/pdf', MAX_ATTACHMENT_SIZE)),
    ).toBeNull();
  });

  it('отклоняет другие форматы и несоответствие MIME', () => {
    expect(validateAttachmentFile(file('photo.webp', 'image/webp', 100))).not.toBeNull();
    expect(
      validateAttachmentFile(file('document.docx', 'application/octet-stream', 100)),
    ).not.toBeNull();
    expect(validateAttachmentFile(file('photo.png', 'application/pdf', 100))).not.toBeNull();
  });

  it('отклоняет пустые и слишком большие файлы', () => {
    expect(validateAttachmentFile(file('photo.jpg', 'image/jpeg', 0))).not.toBeNull();
    expect(
      validateAttachmentFile(file('photo.jpg', 'image/jpeg', MAX_ATTACHMENT_SIZE + 1)),
    ).not.toBeNull();
  });
});

it('accepts only valid files that fit in the remaining slots', () => {
  const valid = file('document.pdf', 'application/pdf', 100);
  const extra = file('photo.png', 'image/png', 100);
  const invalid = file('readme.txt', 'text/plain', 100);
  const result = selectAttachments([invalid, valid, extra], 9);
  expect(result.accepted).toEqual([valid]);
  expect(result.errors).toHaveLength(2);
  expect(selectAttachments([valid], 10).accepted).toEqual([]);
});
