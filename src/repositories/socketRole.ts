import { SOCKET_ROLE_CATEGORIES } from '../constants/manifestSchema';
import type { SocketRole, WeaponPlug, WeaponSocket } from './weaponModels';

const ROLES_BY_CATEGORY: ReadonlyMap<string, SocketRole> = new Map(
  Object.entries(SOCKET_ROLE_CATEGORIES).flatMap(([role, categories]) =>
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- Object.entries widens the keys of this constant to string.
    categories.map((category) => [category, role as SocketRole] as const),
  ),
);

function findRole(plugs: readonly WeaponPlug[]): SocketRole {
  const roles = new Set<SocketRole>();
  for (const { categoryIdentifier } of plugs) {
    // A plug without a category is not evidence, so one damaged plug cannot hide a trait column.
    if (categoryIdentifier) roles.add(ROLES_BY_CATEGORY.get(categoryIdentifier) ?? 'other');
  }
  const [role = 'other'] = roles;
  return roles.size === 1 ? role : 'other';
}

/**
 * Give each socket the role that all of its categorized plugs share, or `other`. Trait columns are
 * numbered in the given order, so pass every socket of one weapon in socket order. A trait socket
 * whose plugs are all unusable becomes `other`, and the columns after it are numbered without it.
 */
export function assignSocketRoles(
  sockets: readonly Omit<WeaponSocket, 'role' | 'traitColumn'>[],
): WeaponSocket[] {
  let traitCount = 0;
  return sockets.map((socket) => {
    const role = findRole(socket.plugs);
    return { ...socket, role, traitColumn: role === 'trait' ? ++traitCount : null };
  });
}
