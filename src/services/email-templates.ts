import { env } from "@/config/env";
import { renderNewsletterBodyHtml, renderNewsletterBodyText } from "@/services/newsletter-content";
import { maskIdDocument } from "@/utils/id-document";

// ============================================================================
// Plantillas de email transaccional. HTML con estilos inline (los clientes de
// correo ignoran <style> y CSS externo) + versión en texto plano.
// ============================================================================

const BRAND = "NOT TODAY";
const ACCENT = "#ff8a00";

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const money = (value: unknown) =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(Number(value));

const longDate = (date: Date) =>
  new Date(date).toLocaleString("es-ES", {
    weekday: "long", day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
    timeZone: "Europe/Madrid",
  });

export const trackUrl = (orderId: string, email: string) =>
  `${env.APP_URL}/track.html?order=${encodeURIComponent(orderId)}&email=${encodeURIComponent(email)}`;

export const ticketQrUrl = (code: string) => `${env.APP_URL}/api/tickets/qr/${encodeURIComponent(code)}`;

function button(href: string, label: string) {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;background:${ACCENT};color:#050505;text-decoration:none;font-weight:bold;text-transform:uppercase;letter-spacing:1px;padding:14px 24px;font-family:Arial,sans-serif;font-size:13px;">${escapeHtml(label)}</a>`;
}

// preheader: texto que el cliente de correo enseña junto al asunto (oculto en el cuerpo).
function layout(title: string, bodyHtml: string, footerHtml = "", preheader = "") {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#050505;">
  ${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>` : ""}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#050505;">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#131313;border:1px solid #353535;">
        <tr><td style="padding:24px 28px;border-bottom:1px solid #353535;font-family:Arial,sans-serif;font-weight:900;font-size:20px;letter-spacing:2px;color:#e5e2e1;">
          ${BRAND}<span style="color:${ACCENT};">.</span>
        </td></tr>
        <tr><td style="padding:28px;font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#c4c7c8;">
          <h1 style="margin:0 0 16px;font-size:26px;line-height:1.1;text-transform:uppercase;color:#e5e2e1;">${escapeHtml(title)}</h1>
          ${bodyHtml}
        </td></tr>
        <tr><td style="padding:20px 28px;border-top:1px solid #353535;font-family:Arial,sans-serif;font-size:11px;color:#8e9192;">
          ${footerHtml || `${BRAND} Collective · <a href="${env.APP_URL}" style="color:#8e9192;">${escapeHtml(env.APP_URL.replace(/^https?:\/\//, ""))}</a>`}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

// --------------------------------------------------------------------------
// Tipos de entrada (subconjunto de Prisma que necesitan las plantillas)
// --------------------------------------------------------------------------

export interface OrderEmailData {
  id: string;
  email: string;
  subtotal: unknown;
  discountAmount: unknown;
  shippingCost: unknown;
  total: unknown;
  shippingMethodName: string | null;
  shippingName: string | null;
  shippingAddress: string | null;
  shippingCity: string | null;
  shippingPostalCode: string | null;
  shippingCountry: string | null;
  trackingCode: string | null;
  taxAmount: unknown;
  taxExempt: boolean;
  items: {
    quantity: number;
    unitPrice: unknown;
    variantLabel: string;
    product: { name: string; productType: string };
  }[];
  tickets: {
    code: string;
    holderName: string | null;
    holderDocument: string | null;
    event: { title: string; date: Date; venue: string };
  }[];
}

function itemsTable(order: OrderEmailData) {
  const rows = order.items
    .map((i) => {
      const size = i.product.productType === "TICKET_EVENTO" || !i.variantLabel ? "" : ` (${i.variantLabel})`;
      return `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #353535;color:#e5e2e1;">${i.quantity}x ${escapeHtml(i.product.name)}${escapeHtml(size)}</td>
        <td style="padding:8px 0;border-bottom:1px solid #353535;text-align:right;white-space:nowrap;">${money(Number(i.unitPrice) * i.quantity)}</td>
      </tr>`;
    })
    .join("");
  const discount = Number(order.discountAmount) > 0
    ? `<tr><td style="padding:4px 0;color:${ACCENT};">Descuento</td><td style="padding:4px 0;text-align:right;color:${ACCENT};">-${money(order.discountAmount)}</td></tr>`
    : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;margin:16px 0;">
    ${rows}
    <tr><td style="padding:8px 0 4px;">Subtotal</td><td style="padding:8px 0 4px;text-align:right;">${money(order.subtotal)}</td></tr>
    ${discount}
    ${order.items.some((i) => i.product.productType !== "TICKET_EVENTO") ? `<tr><td style="padding:4px 0;">Envío${order.shippingMethodName ? ` · ${escapeHtml(order.shippingMethodName)}` : ""}</td><td style="padding:4px 0;text-align:right;">${Number(order.shippingCost) === 0 ? "Gratis" : money(order.shippingCost)}</td></tr>` : ""}
    <tr><td style="padding:8px 0;border-top:1px solid #353535;color:#e5e2e1;font-weight:bold;">Total</td><td style="padding:8px 0;border-top:1px solid #353535;text-align:right;color:#e5e2e1;font-weight:bold;">${money(order.total)}</td></tr>
    <tr><td colspan="2" style="padding:0;font-size:12px;color:#8e9192;">${order.taxExempt ? "Productos sin IVA (exportación)" : `IVA incluido: ${money(order.taxAmount)}`}</td></tr>
  </table>`;
}

function itemsText(order: OrderEmailData) {
  return [
    ...order.items.map((i) =>
      `${i.quantity}x ${i.product.name}${i.product.productType === "TICKET_EVENTO" || !i.variantLabel ? "" : ` (${i.variantLabel})`} — ${money(Number(i.unitPrice) * i.quantity)}`),
    `Total: ${money(order.total)}`,
  ].join("\n");
}

function ticketsHtml(order: OrderEmailData) {
  if (!order.tickets.length) return "";
  const blocks = order.tickets
    .map((t, idx) => `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:12px 0;border:1px solid ${ACCENT};">
        <tr>
          <td style="padding:16px;vertical-align:top;">
            <div style="font-size:11px;letter-spacing:2px;color:${ACCENT};text-transform:uppercase;">Entrada ${idx + 1} de ${order.tickets.length}</div>
            <div style="font-size:18px;font-weight:bold;color:#e5e2e1;text-transform:uppercase;margin-top:4px;">${escapeHtml(t.event.title)}</div>
            <div style="font-size:13px;margin-top:4px;">${escapeHtml(longDate(t.event.date))}<br>${escapeHtml(t.event.venue)}</div>
            ${t.holderName ? `<div style="font-size:13px;margin-top:8px;color:#e5e2e1;">A nombre de <strong>${escapeHtml(t.holderName)}</strong>${t.holderDocument ? ` · DNI ${escapeHtml(maskIdDocument(t.holderDocument))}` : ""} · en la puerta te pedirán ese documento</div>` : ""}
            <div style="font-family:monospace;font-size:12px;margin-top:8px;color:#8e9192;">${escapeHtml(t.code)}</div>
          </td>
          <td width="140" style="padding:12px;background:#ffffff;" align="center">
            <img src="${escapeHtml(ticketQrUrl(t.code))}" width="120" height="120" alt="QR ${escapeHtml(t.code)}" style="display:block;">
          </td>
        </tr>
      </table>`)
    .join("");
  return `<h2 style="margin:24px 0 4px;font-size:18px;text-transform:uppercase;color:#e5e2e1;">Tus entradas</h2>
    <p style="margin:0;">Enseña cada QR en la puerta (en el móvil vale). Cada código solo se puede usar una vez.</p>
    ${blocks}`;
}

// Información legal que la confirmación del pedido tiene que llevar en soporte
// duradero (LGDCU art. 98.7): vendedor, condiciones, desistimiento y garantía.
function legalNoticeParts(hasPhysical: boolean, hasTickets: boolean) {
  const seller = [env.COMPANY_NAME, env.COMPANY_TAX_ID && `NIF ${env.COMPANY_TAX_ID}`, env.COMPANY_ADDRESS].filter(Boolean).join(" · ");
  const ticketsRule = "Las entradas para un evento en fecha concreta no admiten desistimiento (art. 103.l LGDCU); si el evento se cancela, te devolvemos el importe.";
  const rights = [
    hasPhysical && "Tienes 14 días naturales desde que recibes el pedido para desistir sin dar explicaciones, desde el seguimiento del pedido o con el formulario de devoluciones. Los productos tienen una garantía legal de 3 años.",
    hasTickets && ticketsRule,
  ].filter(Boolean).join(" ");
  return { seller, rights, terms: `${env.APP_URL}/terms.html`, returns: `${env.APP_URL}/devoluciones.html` };
}

function legalNoticeHtml(hasPhysical: boolean, hasTickets: boolean) {
  const p = legalNoticeParts(hasPhysical, hasTickets);
  return `<p style="margin:24px 0 0;font-size:12px;color:#8e9192;">${escapeHtml(p.rights)} <a href="${escapeHtml(p.terms)}" style="color:#8e9192;">Condiciones de compra</a> · <a href="${escapeHtml(p.returns)}" style="color:#8e9192;">Devoluciones, desistimiento y garantía</a> (incluye el formulario de desistimiento).<br>Vendedor: ${escapeHtml(p.seller)}</p>`;
}

function legalNoticeText(hasPhysical: boolean, hasTickets: boolean) {
  const p = legalNoticeParts(hasPhysical, hasTickets);
  return `${p.rights}\nCondiciones de compra: ${p.terms}\nDevoluciones, desistimiento y garantía: ${p.returns}\nVendedor: ${p.seller}`;
}

// --------------------------------------------------------------------------
// Plantillas
// --------------------------------------------------------------------------

export function orderConfirmationEmail(order: OrderEmailData) {
  const hasPhysical = order.items.some((i) => i.product.productType !== "TICKET_EVENTO");
  const address = hasPhysical && order.shippingAddress
    ? `<p style="margin:16px 0 0;"><strong style="color:#e5e2e1;">Envío a:</strong><br>${escapeHtml(order.shippingName)}<br>${escapeHtml(order.shippingAddress)}<br>${escapeHtml([order.shippingPostalCode, order.shippingCity, order.shippingCountry].filter(Boolean).join(", "))}</p>`
    : "";
  const html = layout(
    "Pedido confirmado",
    `<p style="margin:0;">Hemos recibido tu pago. Gracias por apoyar al colectivo.</p>
     <p style="margin:8px 0 0;font-family:monospace;font-size:12px;color:#8e9192;">Pedido ${escapeHtml(order.id)}</p>
     ${itemsTable(order)}
     ${address}
     ${ticketsHtml(order)}
     <p style="margin:24px 0 0;">${button(trackUrl(order.id, order.email), order.tickets.length ? "Ver pedido y entradas" : "Seguir mi pedido")}</p>
     ${legalNoticeHtml(hasPhysical, order.tickets.length > 0)}`
  );
  const ticketsText = order.tickets.length
    ? `\n\nTus entradas (enseña el QR en la puerta; también las tienes en el enlace de seguimiento):\n${order.tickets
        .map((t) => `- ${t.event.title} · ${longDate(t.event.date)} · ${t.event.venue}${t.holderName ? ` · a nombre de ${t.holderName}${t.holderDocument ? ` (DNI ${maskIdDocument(t.holderDocument)})` : ""}` : ""} · código ${t.code}`)
        .join("\n")}`
    : "";
  const text = `Pedido confirmado (${order.id})\n\n${itemsText(order)}${ticketsText}\n\nSeguimiento: ${trackUrl(order.id, order.email)}\n\n${legalNoticeText(hasPhysical, order.tickets.length > 0)}`;
  return { subject: order.tickets.length ? `Tus entradas · pedido confirmado` : `Pedido confirmado · ${BRAND}`, html, text };
}

export function orderShippedEmail(order: OrderEmailData) {
  const tracking = order.trackingCode
    ? `<p style="margin:16px 0 0;">Código de seguimiento${order.shippingMethodName ? ` (${escapeHtml(order.shippingMethodName)})` : ""}:<br><span style="font-family:monospace;font-size:16px;color:${ACCENT};">${escapeHtml(order.trackingCode)}</span></p>`
    : "";
  const html = layout(
    "Tu pedido va en camino",
    `<p style="margin:0;">Tu pedido ya ha salido de nuestras manos.</p>
     <p style="margin:8px 0 0;font-family:monospace;font-size:12px;color:#8e9192;">Pedido ${escapeHtml(order.id)}</p>
     ${tracking}
     ${itemsTable(order)}
     <p style="margin:24px 0 0;">${button(trackUrl(order.id, order.email), "Seguir mi pedido")}</p>`
  );
  const text = `Tu pedido ${order.id} va en camino.${order.trackingCode ? `\nTracking: ${order.trackingCode}` : ""}\n\n${itemsText(order)}\n\nSeguimiento: ${trackUrl(order.id, order.email)}`;
  return { subject: `Pedido enviado · ${BRAND}`, html, text };
}

export function orderRefundedEmail(order: OrderEmailData) {
  const html = layout(
    "Reembolso emitido",
    `<p style="margin:0;">Hemos reembolsado tu pedido por importe de <strong style="color:#e5e2e1;">${money(order.total)}</strong>. Según tu banco, puede tardar entre 5 y 10 días en aparecer en tu cuenta.</p>
     <p style="margin:8px 0 0;font-family:monospace;font-size:12px;color:#8e9192;">Pedido ${escapeHtml(order.id)}</p>
     ${order.tickets.length ? `<p style="margin:16px 0 0;">Las entradas de este pedido han quedado anuladas.</p>` : ""}
     ${itemsTable(order)}`
  );
  const text = `Hemos reembolsado tu pedido ${order.id} (${money(order.total)}). Puede tardar 5-10 días en aparecer en tu cuenta.${order.tickets.length ? "\nLas entradas de este pedido han quedado anuladas." : ""}`;
  return { subject: `Reembolso de tu pedido · ${BRAND}`, html, text };
}

// --------------------------------------------------------------------------
// Desistimiento online
// --------------------------------------------------------------------------

export interface WithdrawalEmailData {
  id: string;
  email: string;
  name: string;
  note: string | null;
  requestedAt: Date;
  items: { quantity: number; variantLabel: string; product: { name: string } }[];
}

const withdrawalItems = (w: WithdrawalEmailData) =>
  w.items.map((i) => `${i.quantity}x ${i.product.name}${i.variantLabel ? ` (${i.variantLabel})` : ""}`);

/** Acuse de recibo del desistimiento, en soporte duradero (art. 11 bis Dir. 2011/83). */
export function withdrawalReceiptEmail(w: WithdrawalEmailData) {
  const when = longDate(w.requestedAt);
  const html = layout(
    "Hemos recibido tu desistimiento",
    `<p style="margin:0;">Confirmamos que el <strong style="color:#e5e2e1;">${escapeHtml(when)}</strong> nos comunicaste que desistes del contrato de este pedido.</p>
     <p style="margin:8px 0 0;font-family:monospace;font-size:12px;color:#8e9192;">Pedido ${escapeHtml(w.id)} · ${escapeHtml(w.name)}</p>
     <p style="margin:16px 0 0;">${withdrawalItems(w).map(escapeHtml).join("<br>")}</p>
     <h2 style="margin:24px 0 4px;font-size:16px;text-transform:uppercase;color:#e5e2e1;">Qué pasa ahora</h2>
     <p style="margin:0;">Devuélvenos los productos en un plazo máximo de 14 días naturales desde hoy. Te escribiremos con la dirección de devolución si no la tienes ya. Te reembolsaremos el importe, incluido el envío estándar, por el mismo medio de pago en un máximo de 14 días desde hoy; podemos esperar a recibir los productos o la prueba de que los has enviado.</p>
     <p style="margin:24px 0 0;">${button(trackUrl(w.id, w.email), "Ver mi pedido")}</p>`
  );
  const text = `Hemos recibido tu desistimiento (${when}).\n\nPedido ${w.id} · ${w.name}\n${withdrawalItems(w).join("\n")}\n\nDevuélvenos los productos en un máximo de 14 días naturales desde hoy. Te reembolsaremos el importe, incluido el envío estándar, por el mismo medio de pago en un máximo de 14 días desde hoy; podemos esperar a recibir los productos o la prueba de su envío.\n\nSeguimiento: ${trackUrl(w.id, w.email)}`;
  return { subject: `Desistimiento recibido · ${BRAND}`, html, text };
}

/** Aviso interno a la tienda: hay un desistimiento que gestionar. */
export function withdrawalAdminEmail(w: WithdrawalEmailData) {
  const when = longDate(w.requestedAt);
  const html = layout(
    "Nuevo desistimiento",
    `<p style="margin:0;"><strong style="color:#e5e2e1;">${escapeHtml(w.name)}</strong> (${escapeHtml(w.email)}) ha desistido del pedido el ${escapeHtml(when)}.</p>
     <p style="margin:8px 0 0;font-family:monospace;font-size:12px;color:#8e9192;">Pedido ${escapeHtml(w.id)}</p>
     <p style="margin:16px 0 0;">${withdrawalItems(w).map(escapeHtml).join("<br>")}</p>
     ${w.note ? `<p style="margin:16px 0 0;"><strong style="color:#e5e2e1;">Comentario:</strong><br>${escapeHtml(w.note)}</p>` : ""}
     <p style="margin:16px 0 0;">Plazo legal para reembolsar: 14 días desde hoy (puedes esperar a recibir los productos). El reembolso se hace desde el panel, en Pedidos.</p>`
  );
  const text = `${w.name} (${w.email}) ha desistido del pedido ${w.id} el ${when}.\n${withdrawalItems(w).join("\n")}${w.note ? `\n\nComentario: ${w.note}` : ""}\n\nReembolso desde el panel en un máximo de 14 días.`;
  return { subject: `Desistimiento · pedido ${w.id}`, html, text };
}

/** Pago recibido cuando el pedido ya había caducado y el stock ya no estaba disponible. */
export function latePaymentRefundedEmail(order: OrderEmailData) {
  const html = layout(
    "No hemos podido completar tu pedido",
    `<p style="margin:0;">Tu pago llegó cuando la reserva del pedido ya había caducado y las unidades se habían vendido. <strong style="color:#e5e2e1;">Te hemos devuelto el importe completo (${money(order.total)})</strong>; según tu banco, puede tardar entre 5 y 10 días en aparecer.</p>
     <p style="margin:8px 0 0;font-family:monospace;font-size:12px;color:#8e9192;">Pedido ${escapeHtml(order.id)}</p>
     ${itemsTable(order)}
     <p style="margin:16px 0 0;">Sentimos las molestias.</p>`
  );
  const text = `Tu pago del pedido ${order.id} llegó cuando la reserva ya había caducado y no quedaba stock. Te hemos devuelto el importe completo (${money(order.total)}).`;
  return { subject: `Pedido no completado: reembolso emitido · ${BRAND}`, html, text };
}

export function unsubscribeUrl(token: string) {
  return `${env.APP_URL}/newsletter.html?baja=${encodeURIComponent(token)}`;
}

/** Baja en un clic (RFC 8058) para la cabecera List-Unsubscribe-Post de Gmail/Yahoo. */
export function oneClickUnsubscribeUrl(token: string) {
  return `${env.APP_URL}/api/newsletter/one-click/${encodeURIComponent(token)}`;
}

export function newsletterWelcomeEmail(token: string) {
  const unsub = unsubscribeUrl(token);
  const html = layout(
    "Estás dentro",
    `<p style="margin:0;">Te has suscrito a la newsletter de ${BRAND}: lanzamientos, fechas y acceso anticipado a los drops antes que nadie. Un correo cada dos semanas, sin ruido.</p>
     <p style="margin:24px 0 0;">${button(env.APP_URL, "Ir a la web")}</p>`,
    `Recibes este correo porque te suscribiste en ${escapeHtml(env.APP_URL.replace(/^https?:\/\//, ""))}. <a href="${escapeHtml(unsub)}" style="color:#8e9192;">Darme de baja</a>.`
  );
  const text = `Te has suscrito a la newsletter de ${BRAND}.\n\nPara darte de baja: ${unsub}`;
  return {
    subject: `Bienvenido a la newsletter · ${BRAND}`,
    html,
    text,
    headers: { "List-Unsubscribe": `<${unsub}>` },
  };
}

export function bookingReceivedEmail(booking: { type: string; requesterName: string; email: string; details: string }) {
  const label = booking.type === "CONTRATACION" ? "Booking" : "Colaboración";
  const html = layout(
    `Nueva solicitud: ${label}`,
    `<p style="margin:0;"><strong style="color:#e5e2e1;">${escapeHtml(booking.requesterName)}</strong> &lt;${escapeHtml(booking.email)}&gt;</p>
     <p style="margin:16px 0 0;white-space:pre-line;">${escapeHtml(booking.details)}</p>
     <p style="margin:24px 0 0;">${button(`${env.APP_URL}/admin.html#bookings`, "Abrir en el panel")}</p>`
  );
  const text = `Nueva solicitud (${label}) de ${booking.requesterName} <${booking.email}>\n\n${booking.details}`;
  return { subject: `Nueva solicitud de ${label.toLowerCase()}: ${booking.requesterName}`, html, text };
}

// --------------------------------------------------------------------------
// Stock, drops y carritos
// --------------------------------------------------------------------------

export const productUrl = (slug: string) => `${env.APP_URL}/producto/${encodeURIComponent(slug)}`;

/** Aviso interno al equipo: variantes que han caído al umbral de stock bajo. */
export function lowStockEmail(rows: { product: string; variant: string; available: number }[]) {
  const list = rows
    .map((r) => `<tr><td style="padding:6px 0;border-bottom:1px solid #353535;color:#e5e2e1;">${escapeHtml(r.product)} <span style="color:#8e9192;">(${escapeHtml(r.variant)})</span></td><td style="padding:6px 0;border-bottom:1px solid #353535;text-align:right;color:${ACCENT};">${r.available} ud.</td></tr>`)
    .join("");
  const html = layout(
    "Stock bajo",
    `<p style="margin:0;">Estas variantes han quedado con pocas unidades disponibles:</p>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;margin:16px 0;">${list}</table>
     <p style="margin:24px 0 0;">${button(`${env.APP_URL}/admin.html#products`, "Reponer en el panel")}</p>`
  );
  const text = `Stock bajo:\n${rows.map((r) => `- ${r.product} (${r.variant}): ${r.available} ud.`).join("\n")}`;
  return { subject: `Stock bajo: ${rows.length} variante(s)`, html, text };
}

export function restockEmail(p: { name: string; slug: string; variant: string }) {
  const url = productUrl(p.slug);
  const html = layout(
    "Ha vuelto",
    `<p style="margin:0;"><strong style="color:#e5e2e1;">${escapeHtml(p.name)}</strong> (${escapeHtml(p.variant)}) vuelve a estar disponible. Las unidades son limitadas: si lo quieres, no esperes mucho.</p>
     <p style="margin:24px 0 0;">${button(url, "Lo quiero")}</p>`,
    `Recibes este aviso porque lo pediste en la tienda. Solo te escribimos una vez.`
  );
  return { subject: `Ha vuelto: ${p.name}`, html, text: `${p.name} (${p.variant}) vuelve a estar disponible: ${url}` };
}

export function dropOpenEmail(p: { name: string; slug: string }) {
  const url = productUrl(p.slug);
  const html = layout(
    "El drop está abierto",
    `<p style="margin:0;"><strong style="color:#e5e2e1;">${escapeHtml(p.name)}</strong> ya está a la venta. Tirada limitada, sin reposición.</p>
     <p style="margin:24px 0 0;">${button(url, "Entrar al drop")}</p>`,
    `Recibes este aviso porque te apuntaste a la lista de espera del drop. Solo te escribimos una vez.`
  );
  return { subject: `Ya disponible: ${p.name}`, html, text: `${p.name} ya está a la venta: ${url}` };
}

export function abandonedCartEmail(cart: {
  id: string;
  items: { quantity: number; product: { name: string; price: unknown }; productVariant: { size: string; color: string } }[];
}) {
  const url = `${env.APP_URL}/checkout.html?cart=${encodeURIComponent(cart.id)}`;
  const rows = cart.items
    .map((i) => `<tr><td style="padding:6px 0;border-bottom:1px solid #353535;color:#e5e2e1;">${i.quantity}x ${escapeHtml(i.product.name)} <span style="color:#8e9192;">(${escapeHtml(i.productVariant.color ? `${i.productVariant.color} / ${i.productVariant.size}` : i.productVariant.size)})</span></td><td style="padding:6px 0;border-bottom:1px solid #353535;text-align:right;">${money(Number(i.product.price) * i.quantity)}</td></tr>`)
    .join("");
  const html = layout(
    "Te dejaste algo",
    `<p style="margin:0;">Tu carrito sigue aquí, pero el stock no te espera: las unidades no quedan reservadas hasta que completas el pago.</p>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;margin:16px 0;">${rows}</table>
     <p style="margin:24px 0 0;">${button(url, "Terminar la compra")}</p>`,
    `Recibes este correo porque dejaste un carrito a medias en ${escapeHtml(env.APP_URL.replace(/^https?:\/\//, ""))}. Solo te lo recordamos una vez.`
  );
  return {
    subject: `Tu carrito te espera · ${BRAND}`,
    html,
    text: `Tu carrito sigue esperándote: ${url}`,
  };
}

// --------------------------------------------------------------------------
// Newsletter (campañas del panel)
// --------------------------------------------------------------------------

export interface NewsletterCampaignContent {
  /** Con id, el email enlaza a su número en la web (newsletter.html?numero=<id>). */
  id?: string;
  subject: string;
  preheader?: string | null;
  heading: string;
  body: string;
  imageUrl?: string | null;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
}

// "NTY Notes": la versión email de la newsletter, con la misma cabecera tipo
// revista que newsletter.html. Tablas y estilos inline para los clientes de correo.
function newsletterLayout(campaign: NewsletterCampaignContent, unsub: string) {
  const font = "Helvetica,Arial,sans-serif";
  const site = escapeHtml(env.APP_URL.replace(/^https?:\/\//, ""));
  const webUrl = campaign.id
    ? `${env.APP_URL}/newsletter.html?numero=${encodeURIComponent(campaign.id)}`
    : `${env.APP_URL}/newsletter.html`;
  const today = new Date().toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Madrid" });
  const row = (style: string, content: string, cls = "px") =>
    `<tr><td class="${cls}" style="${style}">${content}</td></tr>`;
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(campaign.heading)}</title>
<style>@media(max-width:620px){.px{padding-left:20px!important;padding-right:20px!important}.h1{font-size:36px!important}}</style></head>
<body style="margin:0;padding:0;background:#050505;">
  ${campaign.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(campaign.preheader)}</div>` : ""}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#050505;">
    <tr><td align="center" style="padding:24px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#131313;color:#ece9e8;border-collapse:collapse;">
        ${row("padding:22px 36px;border-bottom:3px solid #ece9e8;", `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="font:700 13px ${font};color:#a9a4a2;">${escapeHtml(today)}</td>
          <td align="right"><a href="${escapeHtml(webUrl)}" style="font:700 13px ${font};color:${ACCENT};">Ver en la web</a></td>
        </tr></table>`)}
        ${row(`padding:26px 36px 6px;font:700 72px/0.85 ${font};letter-spacing:-3px;color:#ece9e8;`, `NTY <span style="color:${ACCENT};font-weight:400;font-size:34px;letter-spacing:-1px;">Notes</span>`)}
        ${row(`padding:10px 36px 26px;font:14px/1.5 ${font};color:#a9a4a2;`, "Lo que pasa dentro del colectivo, cada dos semanas.")}
        ${campaign.imageUrl ? row("padding:0;", `<img src="${escapeHtml(campaign.imageUrl)}" width="600" alt="" style="display:block;width:100%;max-width:600px;height:auto;border:0;">`, "") : ""}
        ${row(`padding:30px 36px 0;font:700 46px/1 ${font};letter-spacing:-1.5px;color:#ece9e8;`, escapeHtml(campaign.heading), "px h1")}
        ${campaign.preheader ? row(`padding:16px 36px 0;font:18px/1.5 ${font};color:#cfcac8;`, escapeHtml(campaign.preheader)) : ""}
        ${row(`padding:20px 36px 8px;font:16px/1.65 ${font};color:#d6d2d0;`, renderNewsletterBodyHtml(campaign.body))}
        ${campaign.ctaLabel && campaign.ctaUrl
          ? row("padding:0 36px 34px;", `<a href="${escapeHtml(campaign.ctaUrl)}" style="display:inline-block;background:#ece9e8;color:#131313;font:700 15px ${font};padding:14px 22px;text-decoration:none;">${escapeHtml(campaign.ctaLabel)} &rarr;</a>`)
          : ""}
        ${row(`padding:26px 36px;background:${ACCENT};color:#131313;`, `<div style="font:700 22px/1.2 ${font};">Lee este número y los anteriores en la web</div>
          <div style="margin-top:14px;"><a href="${escapeHtml(webUrl)}" style="display:inline-block;background:#131313;color:#ece9e8;font:700 14px ${font};padding:12px 20px;text-decoration:none;">Abrir NTY Notes</a></div>`)}
        ${row(`padding:26px 36px 32px;font:12px/1.6 ${font};color:#8d8886;border-top:1px solid #2c2a2a;`, `Recibes este correo porque te suscribiste a la newsletter de ${BRAND} en ${site}.<br>
          <a href="${escapeHtml(unsub)}" style="color:#a9a4a2;">Darme de baja</a> · <a href="${env.APP_URL}/privacy.html" style="color:#a9a4a2;">Privacidad</a> · ${BRAND} COLLECTIVE`)}
      </table>
    </td></tr>
  </table>
</body></html>`;
}

/**
 * Email de una campaña. `unsubscribeToken` es el del suscriptor destinatario;
 * sin él (vista previa o correo de prueba) el enlace de baja lleva a la página
 * de la newsletter y no se añaden las cabeceras List-Unsubscribe.
 */
export function newsletterCampaignEmail(campaign: NewsletterCampaignContent, unsubscribeToken: string | null) {
  const unsub = unsubscribeToken ? unsubscribeUrl(unsubscribeToken) : `${env.APP_URL}/newsletter.html`;
  const html = newsletterLayout(campaign, unsub);
  const text = [
    campaign.heading.toUpperCase(),
    renderNewsletterBodyText(campaign.body),
    campaign.ctaLabel && campaign.ctaUrl ? `${campaign.ctaLabel}: ${campaign.ctaUrl}` : "",
    `Para darte de baja: ${unsub}`,
  ].filter(Boolean).join("\n\n");
  return {
    subject: campaign.subject,
    html,
    text,
    headers: unsubscribeToken
      ? {
          "List-Unsubscribe": `<${oneClickUnsubscribeUrl(unsubscribeToken)}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        }
      : undefined,
  };
}
