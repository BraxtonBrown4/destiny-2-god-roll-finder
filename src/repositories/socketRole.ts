import { SOCKET_ROLE_CATEGORIES } from '../constants/manifestSchema';
import type { SocketRole, WeaponPlug, WeaponSocket } from './weaponModels';

const ROLES_BY_CATEGORY: ReadonlyMap<string, SocketRole> = new Map(
  Object.entries(SOCKET_ROLE_CATEGORIES).flatMap(([role, categories]) =>
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- Object.entries widens the keys of this constant to string.
    categories.map((category) => [category, role as SocketRole] as const),
  ),
);

/** Collect the role of every plug that has a category. A plug without one is not evidence. */
function findRoles(plugs: readonly WeaponPlug[]): ReadonlySet<SocketRole> {
  const roles = new Set<SocketRole>();
  for (const { categoryIdentifier } of plugs) {
    if (categoryIdentifier) roles.add(ROLES_BY_CATEGORY.get(categoryIdentifier) ?? 'other');
  }
  return roles;
}

/**
 * Give each socket the role that all of its categorized plugs share, or `other`. Pass every socket
 * of one weapon in socket order, because trait columns are numbered in that order. Numbering stops
 * after a socket that might be an unrecognized trait socket, as `WeaponSocket.traitColumn` explains.
 */
export function assignSocketRoles(
  sockets: readonly Omit<WeaponSocket, 'role' | 'traitColumn'>[],
): WeaponSocket[] {
  let traitCount = 0;
  let isColumnKnown = true;
  return sockets.map((socket) => {
    const roles = findRoles(socket.plugs);
    const [onlyRole = 'other'] = roles;
    const role = roles.size === 1 ? onlyRole : 'other';
    if (role === 'trait') {
      return { ...socket, role, traitColumn: isColumnKnown ? ++traitCount : null };
    }
    const isUnclassified = roles.size === 0 && (socket.plugs.length > 0 || !socket.isComplete);
    if (roles.has('trait') || isUnclassified) isColumnKnown = false;
    return { ...socket, role, traitColumn: null };
  });
}
