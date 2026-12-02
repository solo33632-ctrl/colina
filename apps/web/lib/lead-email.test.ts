import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The sender is deliberately thin: it builds a nodemailer transport from the
// SMTP_* / CONTACT_NOTIFY_TO variables, sends one plain-text message, and
// reports success as a boolean. These tests pin that contract without ever
// opening a socket.

const { createTransport, sendMail } = vi.hoisted(() => {
  const sendMail = vi.fn();
  const createTransport = vi.fn(() => ({ sendMail }));
  return { createTransport, sendMail };
});

vi.mock('nodemailer', () => ({ default: { createTransport } }));

import { sendLeadNotification } from './lead-email';

const ENV_KEYS = [
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASSWORD',
  'CONTACT_NOTIFY_TO',
] as const;

const saved = new Map<string, string | undefined>();

beforeEach(() => {
  for (const key of ENV_KEYS) {
    saved.set(key, process.env[key]);
    delete process.env[key];
  }
  sendMail.mockReset();
  sendMail.mockResolvedValue({ accepted: ['sales@example.com'] });
  createTransport.mockClear();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = saved.get(key);
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  vi.restoreAllMocks();
});

describe('sendLeadNotification', () => {
  it('sends the exact plain-text lead email through the configured SMTP server', async () => {
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.SMTP_PORT = '587';
    process.env.SMTP_USER = 'user@example.com';
    process.env.SMTP_PASSWORD = 'secret';
    process.env.CONTACT_NOTIFY_TO = 'sales@example.com';

    await expect(
      sendLeadNotification({
        subject: 'New contact message from Layla',
        text: 'Name: Layla\nEmail: layla@example.com',
      })
    ).resolves.toBe(true);

    expect(createTransport).toHaveBeenCalledWith({
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      auth: { user: 'user@example.com', pass: 'secret' },
    });
    expect(sendMail).toHaveBeenCalledWith({
      from: 'user@example.com',
      to: 'sales@example.com',
      subject: 'New contact message from Layla',
      text: 'Name: Layla\nEmail: layla@example.com',
    });
  });

  it('uses implicit TLS on port 465 and omits auth when no user is set', async () => {
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.SMTP_PORT = '465';
    process.env.CONTACT_NOTIFY_TO = 'sales@example.com';

    await expect(
      sendLeadNotification({ subject: 's', text: 't' })
    ).resolves.toBe(true);

    expect(createTransport).toHaveBeenCalledWith({
      host: 'smtp.example.com',
      port: 465,
      secure: true,
      auth: undefined,
    });
    expect(sendMail).toHaveBeenCalledWith({
      from: 'website@localhost',
      to: 'sales@example.com',
      subject: 's',
      text: 't',
    });
  });

  it('silently skips when the SMTP host or recipient is missing', async () => {
    process.env.CONTACT_NOTIFY_TO = 'sales@example.com';

    await expect(
      sendLeadNotification({ subject: 's', text: 't' })
    ).resolves.toBe(false);

    delete process.env.CONTACT_NOTIFY_TO;
    process.env.SMTP_HOST = 'smtp.example.com';

    await expect(
      sendLeadNotification({ subject: 's', text: 't' })
    ).resolves.toBe(false);

    expect(createTransport).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledTimes(2);
  });

  it('returns false instead of throwing when sending fails', async () => {
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.CONTACT_NOTIFY_TO = 'sales@example.com';
    sendMail.mockRejectedValue(new Error('connection refused'));

    await expect(
      sendLeadNotification({ subject: 's', text: 't' })
    ).resolves.toBe(false);

    expect(console.error).toHaveBeenCalledWith(
      '[lead-email] sending failed:',
      expect.any(Error)
    );
  });
});
