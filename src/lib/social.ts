/** Opens a player's card from anywhere a username is shown. */
export function openPlayer(idOrName: string | undefined): void {
  if (idOrName) window.dispatchEvent(new CustomEvent('player:open', { detail: idOrName }));
}

/** Opens the private chat with a friend in the chat sidebar. */
export function openFriendChat(peer: FriendRow): void {
  window.dispatchEvent(new CustomEvent('friend:chat', { detail: peer }));
}

/** Admin: opens the personal chat with this player in the chat sidebar. */
export function openAdminThread(userId: string): void {
  window.dispatchEvent(new CustomEvent('support:thread', { detail: userId }));
}

/** Support staff: opens the desk on this player. */
export function openDesk(userId: string): void {
  window.dispatchEvent(new CustomEvent('desk:open', { detail: userId }));
}

/** Opens the chat on the Personal tab, where friend requests and friends are. */
export function openFriendsInbox(): void {
  window.dispatchEvent(new Event('social:open'));
}

/** Friend request and friend notifications carry this id prefix, so they open the chat instead of the wallet. */
export const isSocialNotification = (id: string): boolean => id.startsWith('ntf_social_');

/** Friends or requests changed: every list reloads. */
export const socialChanged = () => window.dispatchEvent(new Event('social:update'));

export interface FriendRow {
  userId: string;
  username: string;
  avatarUrl: string | null;
  unread: number;
}
