import type { BungieHash } from '../utils/bungieHash';
import type { WeaponSocket } from './weaponModels';

/**
 * Alternative perk hashes for each trait column, keyed by `WeaponSocket.traitColumn`. One perk from
 * each column is enough. A column with no perks is unrestricted.
 */
export type RollChoices = ReadonlyMap<number, readonly BungieHash[]>;

/**
 * Tell whether one weapon can hold a chosen perk in every restricted trait column at once. Pass the
 * sockets of a single weapon version.
 *
 * Every listed perk counts, including those whose `canCurrentlyRoll` is false or null, and an
 * `initial` perk outside the randomized plugs, which is not proven to combine with the randomized
 * plugs of other sockets. To apply a stricter rule, remove those plugs from the sockets first.
 *
 * A false result is not conclusive when a socket is not complete or a trait socket has no column
 * number, because the perk could be in the part that is unknown.
 */
export function supportsRoll(sockets: readonly WeaponSocket[], choices: RollChoices): boolean {
  // Each column is its own socket, so the columns can be checked independently.
  return [...choices].every(([column, perks]) => {
    if (perks.length === 0) return true;
    const socket = sockets.find(({ traitColumn }) => traitColumn === column);
    return socket?.plugs.some(({ hash }) => perks.includes(hash)) ?? false;
  });
}
