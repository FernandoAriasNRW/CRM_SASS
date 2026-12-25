/**
 * Cómo se lee cada rol del sistema. La clave es la que guarda el servidor y no se traduce.
 */
const ROLE_LABELS: Readonly<Record<string, string>> = {
  Admin: $localize`Administración`,
  Member: $localize`Miembro`,
  Guest: $localize`Invitado`
};

/** El nombre legible, o la clave si llega una desconocida: un hueco no diría nada. */
export function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}
