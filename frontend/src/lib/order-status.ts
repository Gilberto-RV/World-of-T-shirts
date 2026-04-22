/** Etiquetas para estatus devueltos por el backend (español). */
export const STATUS_LABEL: Record<string, string> = {
  "pedido recibido": "Pedido recibido",
  "produccion bajo demanda": "Producción bajo demanda",
  "preparacion de pedido": "Preparación de pedido",
  empaquetado: "Empaquetado",
  enviado: "Enviado",
  entregado: "Entregado",
  cancelado: "Cancelado",
  "devolucion solicitada": "Devolución solicitada",
};

export function labelStatus(status: string) {
  const k = status.trim().toLowerCase();
  return STATUS_LABEL[k] ?? status;
}
