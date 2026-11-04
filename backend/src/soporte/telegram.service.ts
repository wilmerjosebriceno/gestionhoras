import { BadRequestException, Injectable, Logger } from '@nestjs/common';

/**
 * Envío de mensajes por Telegram (Bot API).
 *
 * Se configura con las variables de entorno:
 *   TELEGRAM_BOT_TOKEN  Token del bot (BotFather). Obligatorio para enviar.
 *   TELEGRAM_ENABLED    Interruptor opcional (true/false). Por defecto true.
 *
 * Si no hay token, o la función está deshabilitada, no falla: registra el
 * intento y devuelve `simulado: true` (igual que el correo cuando falta SMTP).
 */
@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);
  private readonly token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  private readonly habilitado = (process.env.TELEGRAM_ENABLED || 'true') === 'true';

  get configurado(): boolean {
    return this.habilitado && !!this.token;
  }

  async enviar(
    chatId: string,
    texto: string,
  ): Promise<{ enviado: boolean; simulado: boolean }> {
    const destino = (chatId || '').trim();
    if (!destino) {
      throw new BadRequestException('No se indicó el chat_id de Telegram.');
    }

    if (!this.configurado) {
      this.logger.warn(
        `[TELEGRAM NO ENVIADO] chat ${destino}: ${(texto || '').slice(0, 100)}`,
      );
      return { enviado: false, simulado: true };
    }

    // Telegram limita a 4096 caracteres por mensaje: se divide si hace falta.
    const partes = this.dividir(texto || '', 4000);
    for (const parte of partes) {
      const res = await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: destino,
          text: parte,
          disable_web_page_preview: true,
        }),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok || data?.ok === false) {
        const detalle = data?.description || `HTTP ${res.status}`;
        this.logger.error(`Error enviando a Telegram (${destino}): ${detalle}`);
        throw new BadRequestException(
          `No se pudo enviar por Telegram: ${detalle}. Verifique que el bot esté en el grupo y el chat_id sea correcto.`,
        );
      }
    }

    this.logger.log(`Mensaje de Telegram enviado a ${destino} (${partes.length} parte(s))`);
    return { enviado: true, simulado: false };
  }

  /** Divide texto largo respetando saltos de línea cuando es posible. */
  private dividir(texto: string, max: number): string[] {
    const t = texto ?? '';
    if (t.length <= max) return [t];

    const partes: string[] = [];
    let resto = t;
    while (resto.length > max) {
      let corte = resto.lastIndexOf('\n', max);
      if (corte <= 0) corte = max;
      partes.push(resto.slice(0, corte));
      resto = resto.slice(corte).replace(/^\n+/, '');
    }
    if (resto) partes.push(resto);
    return partes;
  }
}
