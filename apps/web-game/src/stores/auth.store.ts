import { Store } from './store';
import { tokenStorage } from '../services/token-storage';
import type { AuthPlayer, AuthUser } from '../types/api.types';

export interface AuthState {
  isAuthenticated: boolean;
  user: AuthUser | null;
  player: AuthPlayer | null;
}

export const authStore = new Store<AuthState>({
  isAuthenticated: tokenStorage.isAuthenticated(),
  user: null,
  player: null,
});

export function setAuthenticated(user: AuthUser, player: AuthPlayer, accessToken: string, refreshToken: string, expiresIn: number) {
  tokenStorage.setTokens(accessToken, refreshToken, expiresIn);
  authStore.setState({ isAuthenticated: true, user, player });
}

export function clearAuthenticated() {
  tokenStorage.clear();
  authStore.setState({ isAuthenticated: false, user: null, player: null });
}
