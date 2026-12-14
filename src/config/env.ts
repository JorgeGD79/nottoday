import "dotenv/config";
import { z } from "zod";

// Valores placeholder que jamás deben usarse como secreto real en producción.
// Si JWT_SECRET contiene cualquiera de estos fragmentos, el proceso no arranca.
const WEAK_SECRET_FRAGMENTS = ["cambiar", "changeme", "dev-", "placeholder", "example", "secreto"];

// Parseo de flags booleanas desde variables de entorno (siempre strings).
// Acepta "true"/"1" como verdadero; cualquier otro valor (incl. ausencia) es falso.
const booleanFlag = z
  .enum(["true", "false", "1", "0"])
  .default("false")
  .transform((v) => v === "true" || v === "1");

// Validamos el entorno una sola vez al arrancar: si falta algo crítico
// (p. ej. JWT_SECRET), preferimos que el proceso no arranque a fallar en caliente.
const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    PORT: z.coerce.number().default(4000),
    // Sin comodín por defecto: en producción se exige un origen explícito (ver superRefine).
    CORS_ORIGIN: z.string().default("http://localhost:4000"),

    // Confianza en proxies para obtener la IP real del cliente (rate-limit, audit logs).
    // "false" (por defecto) = NO confiar en X-Forwarded-For (evita spoofing). Detrás de
    // un proxy/CDN (Render, etc.) pon el nº de saltos de confianza, p. ej. "1". También
    // admite una lista de subredes/IPs. NUNCA "true" en producción (confía en el XFF del cliente).
    TRUST_PROXY: z.string().default("false"),

    DATABASE_URL: z.string().min(1, "DATABASE_URL es obligatorio"),
    REDIS_URL: z.string().min(1, "REDIS_URL es obligatorio"),

    JWT_SECRET: z.string().min(32, "JWT_SECRET debe tener al menos 32 caracteres"),
    JWT_EXPIRES_IN: z.string().default("8h"),

    STRIPE_SECRET_KEY: z.string().min(1, "STRIPE_SECRET_KEY es obligatorio"),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),

    // Cloudinary (subida de imágenes del panel). Opcionales: si faltan, el
    // endpoint de subida responde un error claro en vez de tumbar el arranque.
    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),

    // URL pública de la web (sin barra final). Se usa para los enlaces e imágenes
    // (QR de entradas, seguimiento, baja de newsletter) que van dentro de los emails.
    APP_URL: z
      .string()
      .url()
      .default("http://localhost:4000")
      .transform((v) => v.replace(/\/+$/, "")),

    // Interruptor general de emails. Apagado por defecto: mientras sea false no
    // sale ningún correo (se registran en el log), aunque haya RESEND_API_KEY.
    EMAILS_ENABLED: booleanFlag,

    // Emails transaccionales vía Resend (https://resend.com). Opcional: sin
    // RESEND_API_KEY los emails no se envían, solo se registran en el log.
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().default("NOT TODAY <no-reply@nottoday.com>"),
    // Buzón que recibe los avisos internos (bookings nuevos) y las respuestas.
    EMAIL_REPLY_TO: z.string().email().optional(),

    // Envío de newsletters desde el panel (campañas y correos de prueba).
    // Apagado por defecto e independiente de EMAILS_ENABLED: se pueden activar
    // los emails de pedidos sin permitir envíos masivos. Con false, el panel deja
    // redactar y previsualizar, pero no sale ningún correo de newsletter.
    NEWSLETTER_SENDING_ENABLED: booleanFlag,
    // Pausa entre correos de una campaña (Resend admite ~2 por segundo en el plan base).
    NEWSLETTER_SEND_INTERVAL_MS: z.coerce.number().int().min(0).max(60_000).default(600),

    // Datos fiscales del emisor que aparecen en las facturas y en el aviso legal
    // de la web (GET /api/legal: una sola fuente para facturas y páginas).
    COMPANY_NAME: z.string().default("NOT TODAY COLLECTIVE"),
    COMPANY_TAX_ID: z.string().default("[NIF PENDIENTE]"),
    COMPANY_ADDRESS: z.string().default("[Dirección fiscal pendiente]"),
    COMPANY_EMAIL: z.string().default(""),
    // Datos registrales (Registro Mercantil o el que corresponda). Opcional.
    COMPANY_REGISTRY: z.string().default(""),
    // IVA aplicado al envío (los productos llevan el suyo propio).
    SHIPPING_TAX_RATE: z.coerce.number().min(0).max(100).default(21),
    // Unidades disponibles a partir de las cuales se avisa de stock bajo.
    LOW_STOCK_THRESHOLD: z.coerce.number().int().nonnegative().default(3),
    // Solo se recuerdan carritos abandonados hace menos de N días.
    ABANDONED_CART_REMINDER_MAX_AGE_DAYS: z.coerce.number().int().positive().default(7),

    // Tienda abierta al público. Con false (por defecto, mientras ropa, joyas y
    // entradas no están listas) la web muestra "Coming soon" en Tienda y Tickets,
    // oculta carrito, submenú SHOP y banner del drop, redirige fichas de producto
    // y categorías a /store.html, las quita del sitemap y rechaza nuevos pagos.
    SHOP_ENABLED: booleanFlag,

    // Solo desarrollo/pruebas: salta la llamada a Stripe en el checkout y confirma
    // el pedido como pagado directamente, para poder simular la web de punta a punta
    // sin claves de Stripe reales. PROHIBIDO en producción (ver superRefine).
    CHECKOUT_SKIP_STRIPE: booleanFlag,

    // Cada 15 min: además del barrido de carritos, avisa de los drops que acaban de abrir.
    ABANDONED_CART_CRON: z.string().default("*/15 * * * *"),
    ABANDONED_CART_THRESHOLD_HOURS: z.coerce.number().default(2),

    // Expiración de pedidos PENDIENTE que nunca se pagan: libera la reserva de stock.
    // El TTL debe ser mayor que la ventana de pago típica de Stripe (~15-20 min).
    PENDING_ORDER_CRON: z.string().default("*/5 * * * *"),
    PENDING_ORDER_TTL_MINUTES: z.coerce.number().int().positive().default(30),
  })
  .superRefine((data, ctx) => {
    // En producción endurecemos: nada de secretos placeholder ni CORS abierto,
    // y el webhook de Stripe es obligatorio (única fuente de verdad del pago).
    // Fuera de producción se toleran los valores de ejemplo para no romper el dev local.
    if (data.NODE_ENV === "production") {
      const secretLower = data.JWT_SECRET.toLowerCase();
      if (WEAK_SECRET_FRAGMENTS.some((frag) => secretLower.includes(frag))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_SECRET"],
          message:
            "JWT_SECRET parece un valor de ejemplo/placeholder. Genera uno aleatorio (p. ej. `openssl rand -hex 32`).",
        });
      }

      if (data.CORS_ORIGIN.trim() === "*") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["CORS_ORIGIN"],
          message: "CORS_ORIGIN no puede ser '*' en producción. Indica el/los dominio(s) reales del frontend.",
        });
      }
      if (!data.STRIPE_WEBHOOK_SECRET || data.STRIPE_WEBHOOK_SECRET.trim() === "") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["STRIPE_WEBHOOK_SECRET"],
          message:
            "STRIPE_WEBHOOK_SECRET es obligatorio en producción: sin él ningún pago puede confirmarse.",
        });
      }
      if (data.CHECKOUT_SKIP_STRIPE) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["CHECKOUT_SKIP_STRIPE"],
          message:
            "CHECKOUT_SKIP_STRIPE no puede estar activo en producción: saltaría el cobro real y confirmaría pedidos sin pagar.",
        });
      }
      if (data.TRUST_PROXY.trim().toLowerCase() === "true") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["TRUST_PROXY"],
          message:
            "TRUST_PROXY='true' confía en el X-Forwarded-For del cliente (falsificable). Usa el nº de saltos de proxy (p. ej. '1') o una lista de IPs.",
        });
      }
    }
  });

export const env = envSchema.parse(process.env);
export type Env = typeof env;

/**
 * Orígenes permitidos por CORS, admitiendo una lista separada por comas.
 * `*` (solo válido fuera de producción) se devuelve como string para que
 * @fastify/cors lo interprete como comodín.
 */
export const corsOrigin: string | string[] =
  env.CORS_ORIGIN.trim() === "*"
    ? "*"
    : env.CORS_ORIGIN.split(",").map((o) => o.trim()).filter(Boolean);

/**
 * Valor para `trustProxy` de Fastify:
 *   "false" → false (no confiar en XFF)
 *   "true"  → true (solo dev; confía en el XFF del cliente, falsificable)
 *   número  → nº de saltos de proxy de confianza (recomendado detrás de un CDN/proxy)
 *   otro    → lista de subredes/IPs (se pasa tal cual)
 */
export const trustProxy: boolean | number | string = (() => {
  const raw = env.TRUST_PROXY.trim();
  if (raw.toLowerCase() === "false") return false;
  if (raw.toLowerCase() === "true") return true;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
})();
