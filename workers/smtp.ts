/**
 * عميل SMTP بسيط بيشتغل جوه Cloudflare Worker فوق cloudflare:sockets.
 *
 * nodemailer مش بيشتغل في الـWorker (اتجرب: بيفشل في فتح اتصال TCP من الـruntime)،
 * فبننفّذ بروتوكول SMTP بنفسنا:
 *   اتصال TLS على 465 → EHLO → AUTH PLAIN (أو AUTH LOGIN) → MAIL FROM → RCPT TO → DATA → QUIT
 *
 * الباسورد بييجي من متغيرات البيئة على السيرفر (SMTP_USER / SMTP_PASS) ومش بيتكتب في أي لوج.
 * الوحدة دي مش مستخدمة في بناء الواجهة — السيرفر بس اللي بيستوردها.
 */

// @ts-expect-error - وحدة متاحة وقت التشغيل في Cloudflare Workers فقط، من غير تعريفات TypeScript
import { connect } from 'cloudflare:sockets';

const DEFAULT_TIMEOUT_MS = 15_000;

function withTimeout<T>(promise: Promise<T>, label: string, ms = DEFAULT_TIMEOUT_MS): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`smtp timeout: ${label}`)), ms)),
  ]);
}

export type SmtpSession = {
  greeting: string;
  capabilities: string;
  /** يبعت سطر أوامر ويقرأ الرد الكامل (كل سطور الرد المتعدد). */
  command: (line: string) => Promise<string>;
  /** يبعت بيانات خام بدون قراءة رد (للـDATA). */
  raw: (payload: string) => Promise<void>;
  /** يقرأ رد السيرفر من غير ما يبعت أمر. */
  reply: () => Promise<string>;
  close: () => Promise<void>;
};

function replyCode(reply: string): number {
  const match = reply.match(/^(\d{3})/m);
  return match ? Number(match[1]) : 0;
}

/**
 * يفتح جلسة SMTP: اتصال TLS + قراءة الترحيب + EHLO.
 * بيرمي استثناء لو الاتصال أو الترحيب فشل.
 */
export async function openSmtp(host: string, port: number): Promise<SmtpSession> {
  const socket = connect({ hostname: host, port }, { secureTransport: 'on' });
  const writer = socket.writable.getWriter();
  const reader = socket.readable.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = '';
  let closed = false;

  const nextLine = async (): Promise<string> => {
    for (;;) {
      const index = buffer.indexOf('\n');
      if (index >= 0) {
        const line = buffer.slice(0, index).replace(/\r$/, '');
        buffer = buffer.slice(index + 1);
        return line;
      }
      const chunk = await withTimeout(
        reader.read() as Promise<{ value?: Uint8Array; done?: boolean }>,
        'read'
      );
      const { value, done } = chunk;
      if (done) throw new Error('smtp connection closed');
      buffer += decoder.decode(value as Uint8Array, { stream: true });
    }
  };

  // رد SMTP ممكن يكون متعدد السطور: كل السطور بتبدأ "250-" وآخر سطر "250 "
  const readReply = async (): Promise<string> => {
    const lines: string[] = [];
    for (;;) {
      const line = await nextLine();
      lines.push(line);
      if (/^\d{3} /.test(line)) break;
      if (!/^\d{3}[- ]/.test(line)) break;
    }
    return lines.join('\n');
  };

  const command = async (line: string): Promise<string> => {
    await withTimeout(writer.write(encoder.encode(line + '\r\n')), 'write');
    return readReply();
  };

  const raw = async (payload: string): Promise<void> => {
    await withTimeout(writer.write(encoder.encode(payload)), 'write');
  };

  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    try {
      await writer.close();
    } catch {
      /* ignore */
    }
    try {
      await reader.cancel();
    } catch {
      /* ignore */
    }
    try {
      await socket.close();
    } catch {
      /* ignore */
    }
  };

  try {
    const greeting = await readReply();
    if (replyCode(greeting) !== 220) {
      throw new Error(`smtp greeting rejected: ${greeting.split('\n')[0]}`);
    }
    const ehlo = await command('EHLO brandflow-erp');
    if (replyCode(ehlo) !== 250) {
      throw new Error(`smtp EHLO rejected: ${ehlo.split('\n')[0]}`);
    }
    return { greeting, capabilities: ehlo, command, raw, reply: readReply, close };
  } catch (error) {
    await close();
    throw error;
  }
}

function utf8ToBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...Array.from(bytes.subarray(i, i + chunkSize)));
  }
  return btoa(binary);
}

function wrapBase64(value: string): string {
  const lines: string[] = [];
  for (let i = 0; i < value.length; i += 76) lines.push(value.slice(i, i + 76));
  return lines.join('\r\n');
}

export type SmtpMessage = {
  host?: string;
  port?: number;
  user: string;
  pass: string;
  from: string;
  fromName?: string;
  to: string;
  subject: string;
  text: string;
};

function buildMessage(message: SmtpMessage): string {
  const fromHeader = message.fromName
    ? `=?UTF-8?B?${utf8ToBase64(message.fromName)}?= <${message.from}>`
    : `<${message.from}>`;
  const headers = [
    `From: ${fromHeader}`,
    `To: <${message.to}>`,
    `Subject: =?UTF-8?B?${utf8ToBase64(message.subject)}?=`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
  ];
  return `${headers.join('\r\n')}\r\n\r\n${wrapBase64(utf8ToBase64(message.text))}`;
}

/**
 * يبعت رسالة واحدة. بيرجع { ok } أو { ok: false, error } من غير ما يرمي استثناء.
 */
export async function sendSmtpMail(message: SmtpMessage): Promise<{ ok: boolean; error?: string }> {
  const host = message.host || 'smtp.gmail.com';
  const port = message.port || 465;
  let session: SmtpSession | null = null;
  try {
    session = await openSmtp(host, port);

    const canPlain = /AUTH[^\n]*PLAIN/i.test(session.capabilities);
    const canLogin = /AUTH[^\n]*LOGIN/i.test(session.capabilities);

    if (canPlain) {
      const auth = await session.command(`AUTH PLAIN ${utf8ToBase64(`\u0000${message.user}\u0000${message.pass}`)}`);
      if (replyCode(auth) !== 235) throw new Error(`smtp auth failed: ${auth.split('\n')[0]}`);
    } else if (canLogin) {
      const askUser = await session.command('AUTH LOGIN');
      if (replyCode(askUser) !== 334) throw new Error(`smtp auth login refused: ${askUser.split('\n')[0]}`);
      const askPass = await session.command(utf8ToBase64(message.user));
      if (replyCode(askPass) !== 334) throw new Error(`smtp auth user rejected: ${askPass.split('\n')[0]}`);
      const done = await session.command(utf8ToBase64(message.pass));
      if (replyCode(done) !== 235) throw new Error(`smtp auth failed: ${done.split('\n')[0]}`);
    } else {
      throw new Error('smtp server advertises no supported AUTH mechanism');
    }

    const mailFrom = await session.command(`MAIL FROM:<${message.from}>`);
    if (replyCode(mailFrom) !== 250) throw new Error(`smtp MAIL FROM rejected: ${mailFrom.split('\n')[0]}`);

    const rcptTo = await session.command(`RCPT TO:<${message.to}>`);
    if (![250, 251].includes(replyCode(rcptTo))) {
      throw new Error(`smtp RCPT TO rejected: ${rcptTo.split('\n')[0]}`);
    }

    const data = await session.command('DATA');
    if (replyCode(data) !== 354) throw new Error(`smtp DATA rejected: ${data.split('\n')[0]}`);

    await session.raw(`${buildMessage(message)}\r\n.\r\n`);
    const queued = await session.reply();
    if (replyCode(queued) !== 250) throw new Error(`smtp message rejected: ${queued.split('\n')[0]}`);

    await session.command('QUIT').catch(() => '');
    await session.close();
    return { ok: true };
  } catch (error) {
    if (session) await session.close();
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
