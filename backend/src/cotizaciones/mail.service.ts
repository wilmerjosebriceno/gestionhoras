import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import * as dotenv from 'dotenv';
import { SghEmailService } from '../sgh/emails/sgh-email.service';

dotenv.config();

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly emails: SghEmailService) {}

  /** Correos de copia oculta para cotizaciones, sin bloquear el envio. */
  private async bccSeguro(destinatario: string): Promise<string[]> {
    try {
      const lista = await this.emails.bcc('cotizacion');
      const excluir = new Set(
        String(destinatario || '')
          .split(',')
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean),
      );
      return lista.filter((e) => !excluir.has(e.toLowerCase()));
    } catch (e: any) {
      this.logger.warn(
        `No se pudieron leer los correos BCC de cotizacion: ${e?.message ?? e}`,
      );
      return [];
    }
  }

  async enviarCotizacion(
    destinatario: string,
    asunto: string,
    texto: string,
    pdfBuffer: Buffer,
    nombreArchivo = 'cotizacion.pdf',
  ): Promise<{ bcc: number }> {
    const bcc = await this.bccSeguro(destinatario);

    const transport = nodemailer.createTransport({
      host: process.env.MAIL_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.MAIL_PORT || '587', 10),
      secure: process.env.MAIL_SECURE === 'true',
      auth: {
        user: process.env.MAIL_USER,
        pass: process.env.MAIL_PASS,
      },
    });

    const res = await transport.sendMail({
      from: process.env.MAIL_FROM_NAME ? `"${process.env.MAIL_FROM_NAME}" <${process.env.MAIL_FROM || process.env.MAIL_USER}>` : (process.env.MAIL_FROM || process.env.MAIL_USER),
      to: destinatario,
      bcc: bcc.length ? bcc : undefined,
      subject: asunto,
      text: texto,
      attachments: [
        {
          filename: nombreArchivo,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    this.logger.log(
      `Correo enviado a ${destinatario} (id: ${(res as any).messageId}, BCC: ${bcc.length})`,
    );
    return { bcc: bcc.length };
  }
}
