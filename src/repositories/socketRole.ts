import { SOCKET_ROLE_CATEGORIES } from '../constants/manifestSchema';
import type { SocketRole, WeaponPlug, WeaponSocket } from './weaponModels';

const ROLES_BY_CATEGORY: ReadonlyMap<string, SocketRole> = new Map(
  Object.entries(SOCKET_ROLE_CATEGORIES).flatMap(([role, categories]) =>
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- Object.entries widens the keys of this constant to string.
    categories.map((category) => [category, role as SocketRole] as const),
  ),
);

/** Null when the plug has no usable category, so it says nothing about its socket. */
function findPlugRole({ categoryIdentifier }: WeaponPlug): SocketRole | null {
  return categoryIdentifier ? (ROLES_BY_CATEGORY.get(categoryIdentifier) ?? 'other') : null;
}

/**
 * Give each socket the role that all of its categorized plugs share, or `other`. Pass every socket
 * of one weapon in socket order, because trait columns are numbered in that order. Numbering stops
 * after a socket that might be an unrecognized trait socket. See "Trait columns" in ARCHITECTURE.md.
 */
export function assignSocketRoles(
  sockets: readonly Omit<WeaponSocket, 'role' | 'traitColumn'>[],
): WeaponSocket[] {
  let traitCount = 0;
  let isColumnKnown = true;
  return sockets.map((socket) => {
    const plugRoles = new Set(socket.plugs.map(findPlugRole));
    const [firstRole = 'other', ...otherRoles] = [...plugRoles].filter((role) => role !== null);
    const role = otherRoles.length === 0 ? firstRole : 'other';
    if (role === 'trait') {
      return { ...socket, role, traitColumn: isColumnKnown ? ++traitCount : null };
    }
    const mightHoldTraits = plugRoles.has('trait') || plugRoles.has(null) || !socket.isComplete;
    if (role === 'other' && mightHoldTraits) isColumnKnown = false;
    return { ...socket, role, traitColumn: null };
  });
}
