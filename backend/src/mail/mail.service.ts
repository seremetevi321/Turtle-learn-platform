import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  /** Текст письма; ссылку-кнопку добавляет шаблон */
  text: string;
  action?: { label: string; url: string };
}

/**
 * Отправка писем через SMTP (Яндекс, Mail.ru, Unisender и т.п.).
 *
 * Пока SMTP не настроен в .env, письма не уходят, а сайт работает как
 * раньше: восстановление пароля по почте просто не предлагается. В
 * разработке текст письма со ссылкой печатается в лог — так поток можно
 * проверить без почтового ящика.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger('Mail');
  private readonly transport: Transporter | null;
  private readonly from: string;
  readonly appUrl: string;

  constructor(private readonly config: ConfigService) {
    const host = config.get<string>('SMTP_HOST');
    this.from =
      config.get<string>('MAIL_FROM') ?? config.get<string>('SMTP_USER') ?? '';
    this.appUrl = (
      config.get<string>('APP_URL') ??
      config.get<string>('CORS_ORIGIN') ??
      'http://localhost:3000'
    ).replace(/\/$/, '');
    this.transport = host
      ? createTransport({
          host,
          port: Number(config.get('SMTP_PORT') ?? 465),
          secure: (config.get<string>('SMTP_SECURE') ?? 'true') !== 'false',
          auth: {
            user: config.get<string>('SMTP_USER'),
            pass: config.get<string>('SMTP_PASS'),
          },
        })
      : null;
  }

  /** Настроена ли отправка: от этого зависит, предлагать ли сброс по почте */
  get enabled() {
    return this.transport !== null;
  }

  /**
   * Отправить письмо. Ошибку отправки не пробрасывает: регистрация или
   * запрос сброса не должны падать из-за недоступного почтового сервера.
   * Возвращает, ушло ли письмо.
   */
  async send(message: MailMessage): Promise<boolean> {
    if (!this.transport) {
      if (this.config.get('NODE_ENV') !== 'production') {
        this.logger.log(
          `SMTP не настроен, письмо не отправлено.\nКому: ${message.to}\nТема: ${message.subject}\n${message.text}${message.action ? `\n${message.action.label}: ${message.action.url}` : ''}`,
        );
      }
      return false;
    }
    try {
      await this.transport.sendMail({
        from: this.from,
        to: message.to,
        subject: message.subject,
        text: message.action
          ? `${message.text}\n\n${message.action.label}: ${message.action.url}`
          : message.text,
        html: renderHtml(message),
      });
      return true;
    } catch (error) {
      this.logger.error(
        `Письмо «${message.subject}» не отправлено: ${(error as Error).message}`,
      );
      return false;
    }
  }
}

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Простое письмо в цветах платформы: текст и одна кнопка */
function renderHtml({ subject, text, action }: MailMessage) {
  const paragraphs = text
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p style="margin:0 0 14px;line-height:1.55">${escape(p).replace(/\n/g, '<br>')}</p>`,
    )
    .join('');
  const button = action
    ? `<p style="margin:22px 0"><a href="${escape(action.url)}" style="display:inline-block;background:#3B4EDB;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:12px">${escape(action.label)}</a></p>
       <p style="margin:0;color:#6b6f86;font-size:13px;line-height:1.5">Если кнопка не нажимается, скопируйте ссылку в браузер:<br><span style="word-break:break-all">${escape(action.url)}</span></p>`
    : '';
  return `<!doctype html><html lang="ru"><body style="margin:0;background:#F7F7FB;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#16182B">
  <div style="max-width:520px;margin:0 auto;padding:28px 18px">
    <div style="background:#14162B;color:#ffffff;border-radius:18px 18px 0 0;padding:18px 24px;font-weight:800;font-size:18px">TurtleLearn</div>
    <div style="background:#ffffff;border-radius:0 0 18px 18px;padding:24px">
      <h1 style="font-size:20px;margin:0 0 16px">${escape(subject)}</h1>
      ${paragraphs}${button}
    </div>
    <p style="color:#9a9db2;font-size:12px;margin:16px 4px 0">Письмо отправлено автоматически, отвечать на него не нужно.</p>
  </div></body></html>`;
}
